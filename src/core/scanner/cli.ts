#!/usr/bin/env node
/**
 * Certified Handmade — local batch scanner CLI.
 *
 * Everything runs on this machine. No network request is made: `/p/` proof
 * links are only resolved when a matching proof file was imported locally.
 *
 * Usage:
 *   node dist-cli/chm-scan.mjs [options] <files-or-folders-or-zip...>
 *
 * Options:
 *   --manifests <file>   Import a local manifest bundle or .chproof.json (repeatable)
 *   --json <path>        Write JSON results
 *   --csv <path>         Write CSV results
 *   --no-watermark       Skip invisible watermark detection (faster)
 *   --threshold <n>      Combined dHash+pHash Hamming threshold (default 20/128)
 *   --max-files <n>      Safety cap (default 500)
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isSupportedImageName, extractImagesFromZip } from './zipImport';
import { parseManifestFile } from './manifestIndex';
import { decodeRasterNode } from './nodeImage';
import { scanBatch } from './scan';
import { resultsToCsv, resultsToJson, SCAN_STATUS_LABELS } from './exportFormats';
import {
  RESOURCE_BUDGET,
  ResourceBudgetError,
  chargeBudget,
  type ScannerResourceBudget,
} from './resourceBudget';
import type { LocalManifestEntry, ScanResult } from './types';

const MAX_FILES = RESOURCE_BUDGET.batchMaxItems;
const MAX_WALK_DEPTH = 6;

interface CliOptions {
  inputs: string[];
  manifestPaths: string[];
  jsonOut?: string;
  csvOut?: string;
  detectWatermark: boolean;
  perceptualThreshold: number;
  maxFiles: number;
}

export interface InputImage {
  fileName: string;
  bytes: Uint8Array;
}

function usage(): string {
  return `Certified Handmade local batch scanner (offline)

Usage: chm-scan [options] <files | folders | .zip ...>

Options:
  --manifests <file>   Import a manifest bundle JSON or .chproof.json (repeatable)
  --json <path>        Write JSON results
  --csv <path>         Write CSV results
  --no-watermark       Skip invisible watermark detection (faster)
  --threshold <n>      Visual-match Hamming threshold (default 20 of 128)
  --max-files <n>      Safety cap (default ${MAX_FILES})
  -h, --help           Show this help
`;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    inputs: [],
    manifestPaths: [],
    detectWatermark: true,
    perceptualThreshold: 20,
    maxFiles: MAX_FILES,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '-h' || arg === '--help') {
      process.stdout.write(usage());
      process.exit(0);
    } else if (arg === '--manifests') {
      const value = argv[++i];
      if (!value) throw new Error('--manifests requires a path');
      options.manifestPaths.push(value);
    } else if (arg === '--json') {
      const value = argv[++i];
      if (!value) throw new Error('--json requires a path');
      options.jsonOut = value;
    } else if (arg === '--csv') {
      const value = argv[++i];
      if (!value) throw new Error('--csv requires a path');
      options.csvOut = value;
    } else if (arg === '--no-watermark') {
      options.detectWatermark = false;
    } else if (arg === '--threshold') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 0 || value > 128) {
        throw new Error('--threshold must be an integer between 0 and 128');
      }
      options.perceptualThreshold = value;
    } else if (arg === '--max-files') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 1 || value > 5000) {
        throw new Error('--max-files must be between 1 and 5000');
      }
      options.maxFiles = value;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.inputs.push(arg);
    }
  }
  if (options.inputs.length === 0 && options.manifestPaths.length > 0) {
    throw new Error('Provide at least one image, folder, or ZIP to scan');
  }
  return options;
}

/**
 * Reads a file without copying the Buffer into a second array. Files are
 * stat'ed first so the byte limit is enforced *before* readFileSync allocates.
 */
function readFileBytes(filePath: string): Uint8Array {
  const buffer = fs.readFileSync(filePath);
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

function assertFileSize(
  filePath: string,
  limit: number,
  label: string,
  code: 'image-bytes' | 'archive-bytes' | 'manifest-bytes',
): void {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error(`${label} is not a regular file`);
  if (stat.size > limit) {
    throw new ResourceBudgetError(
      code,
      `${label} exceeds the ${Math.round(limit / (1024 * 1024))} MB limit (${stat.size} bytes)`,
    );
  }
}

export function loadManifests(
  manifestPaths: string[],
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): LocalManifestEntry[] {
  if (manifestPaths.length > budget.manifestMaxFiles) {
    throw new ResourceBudgetError(
      'manifest-bytes',
      `At most ${budget.manifestMaxFiles} manifest files can be imported`,
    );
  }
  const entries: LocalManifestEntry[] = [];
  let totalBytes = 0;
  for (const manifestPath of manifestPaths) {
    assertFileSize(manifestPath, budget.manifestMaxFileBytes, manifestPath, 'manifest-bytes');
    totalBytes = chargeBudget(
      totalBytes,
      fs.statSync(manifestPath).size,
      budget.manifestMaxTotalBytes,
      'manifest-bytes',
      'Manifest files',
    );
    const text = fs.readFileSync(manifestPath, 'utf8');
    const parsed = parseManifestFile(text, path.basename(manifestPath));
    const nextEntries: LocalManifestEntry[] = [];
    for (const entry of parsed) {
      if (entries.length + nextEntries.length >= budget.manifestMaxEntries) {
        throw new ResourceBudgetError(
          'manifest-entries',
          `At most ${budget.manifestMaxEntries} manifest entries can be imported`,
        );
      }
      nextEntries.push({ ...entry, id: `${path.basename(manifestPath)}:${entry.id}` });
    }
    entries.push(...nextEntries);
  }
  return entries;
}

export interface InputDescriptor {
  fileName: string;
  absolutePath: string;
  kind: 'image' | 'zip';
}

/**
 * Enumerates files lazily: only paths are held, never image bytes. This keeps
 * a folder with hundreds of large images from loading them all at once.
 */
export function enumerateInputs(
  inputs: string[],
  maxFiles: number = MAX_FILES,
): InputDescriptor[] {
  const found: InputDescriptor[] = [];
  const walk = (target: string, depth: number) => {
    if (found.length >= maxFiles) throw new Error(`Input exceeds the ${maxFiles} file cap`);
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      if (depth > MAX_WALK_DEPTH) throw new Error('Folder nesting is too deep');
      for (const entry of fs
        .readdirSync(target, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.isSymbolicLink()) continue;
        walk(path.join(target, entry.name), depth + 1);
      }
      return;
    }
    if (!stat.isFile()) return;
    if (/\.zip$/i.test(target)) {
      found.push({ fileName: path.basename(target), absolutePath: target, kind: 'zip' });
      return;
    }
    if (!isSupportedImageName(target)) return;
    found.push({ fileName: target, absolutePath: target, kind: 'image' });
  };
  for (const input of inputs) {
    walk(path.resolve(input), 0);
  }
  return found;
}

/**
 * Loads one descriptor's bytes. The size check happens on stat before the
 * read, and ZIPs are validated before fflate allocates their output buffers.
 */
export function loadDescriptor(
  descriptor: InputDescriptor,
  remainingSlots: number,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): InputImage[] {
  if (remainingSlots < 1) {
    throw new ResourceBudgetError('batch-items', 'Input exceeds the file cap');
  }
  if (descriptor.kind === 'image') {
    assertFileSize(descriptor.absolutePath, budget.imageMaxFileBytes, descriptor.fileName, 'image-bytes');
    return [{ fileName: descriptor.fileName, bytes: readFileBytes(descriptor.absolutePath) }];
  }
  assertFileSize(
    descriptor.absolutePath,
    budget.archiveMaxBytes,
    descriptor.fileName,
    'archive-bytes',
  );
  const archiveBytes = readFileBytes(descriptor.absolutePath);
  const images = extractImagesFromZip(archiveBytes, budget);
  if (images.length > remainingSlots) {
    throw new ResourceBudgetError(
      'batch-items',
      `ZIP contains ${images.length} images but only ${remainingSlots} slots remain`,
    );
  }
  return images.map((image) => ({
    fileName: `${descriptor.fileName}:${image.fileName}`,
    bytes: image.bytes,
  }));
}

function printResults(results: ScanResult[], write: (text: string) => void): void {
  const counts = new Map<string, number>();
  for (const result of results) {
    counts.set(result.status, (counts.get(result.status) ?? 0) + 1);
  }
  write(`Scanned ${results.length} file(s)\n`);
  for (const [status, count] of [...counts.entries()].sort()) {
    write(`  ${SCAN_STATUS_LABELS[status as ScanResult['status']]}: ${count}\n`);
  }
  write('\n');
  for (const result of results) {
    write(`${result.fileName}\t${SCAN_STATUS_LABELS[result.status]}\t${result.sha256Hex ?? ''}\n`);
    for (const warning of result.warnings) write(`  ! ${warning}\n`);
    for (const error of result.errors) write(`  x ${error}\n`);
  }
  write(
    '\nReminder: visual similarity, missing watermarks, and invalid proofs are not theft determinations.\n',
  );
}

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/**
 * Testable CLI entry point. Images are scanned one at a time so peak memory is
 * one image (or one archive's extracted entries) instead of the whole folder.
 */
export async function runCli(
  argv: string[],
  io: CliIo = {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  },
): Promise<ScanResult[]> {
  const options = parseArgs(argv);
  const entries = loadManifests(options.manifestPaths);
  const descriptors = enumerateInputs(options.inputs, options.maxFiles);
  const results: ScanResult[] = [];

  for (const descriptor of descriptors) {
    const items = loadDescriptor(descriptor, options.maxFiles - results.length);
    for (const item of items) {
      if (results.length >= options.maxFiles) {
        throw new ResourceBudgetError('batch-items', `Input exceeds the ${options.maxFiles} file cap`);
      }
      const batch = await scanBatch([item], entries, {
        detectWatermark: options.detectWatermark,
        perceptualThreshold: options.perceptualThreshold,
        decodeRaster: decodeRasterNode,
      });
      results.push(...batch);
      const label = path.basename(item.fileName).slice(0, 160);
      io.stderr(`\rScanning ${results.length}: ${label}`);
    }
    // Drop this descriptor's buffers before loading the next one.
    items.length = 0;
  }

  if (results.length === 0) throw new Error('No supported images were found');
  io.stderr('\n');
  printResults(results, io.stdout);

  if (options.jsonOut) {
    fs.writeFileSync(options.jsonOut, resultsToJson(results), 'utf8');
    io.stdout(`JSON written to ${options.jsonOut}\n`);
  }
  if (options.csvOut) {
    fs.writeFileSync(options.csvOut, resultsToCsv(results), 'utf8');
    io.stdout(`CSV written to ${options.csvOut}\n`);
  }
  return results;
}

const isDirectExecution = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(fs.realpathSync(entry)).href;
  } catch {
    return false;
  }
})();

if (isDirectExecution) {
  runCli(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`chm-scan: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  });
}
