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
import { isSupportedImageName, extractImagesFromZip } from './zipImport';
import { parseManifestFile } from './manifestIndex';
import { decodeRasterNode } from './nodeImage';
import { scanBatch } from './scan';
import { resultsToCsv, resultsToJson, SCAN_STATUS_LABELS } from './exportFormats';
import type { LocalManifestEntry, ScanResult } from './types';

const MAX_FILES = 500;
const MAX_MANIFEST_FILES = 20;

interface CliOptions {
  inputs: string[];
  manifestPaths: string[];
  jsonOut?: string;
  csvOut?: string;
  detectWatermark: boolean;
  perceptualThreshold: number;
  maxFiles: number;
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

function loadManifests(paths: string[]): LocalManifestEntry[] {
  if (paths.length > MAX_MANIFEST_FILES) {
    throw new Error(`At most ${MAX_MANIFEST_FILES} manifest files can be imported`);
  }
  const entries: LocalManifestEntry[] = [];
  for (const manifestPath of paths) {
    const text = fs.readFileSync(manifestPath, 'utf8');
    const parsed = parseManifestFile(text, path.basename(manifestPath));
    for (const entry of parsed) {
      entries.push({ ...entry, id: `${path.basename(manifestPath)}:${entry.id}` });
    }
  }
  return entries;
}

interface InputImage {
  fileName: string;
  bytes: Uint8Array;
}

function collectInputs(inputs: string[], maxFiles: number): InputImage[] {
  const collected: InputImage[] = [];
  const push = (fileName: string, bytes: Uint8Array) => {
    if (collected.length >= maxFiles) throw new Error(`Input exceeds the ${maxFiles} file cap`);
    collected.push({ fileName, bytes });
  };

  const walk = (target: string, depth: number) => {
    if (collected.length >= maxFiles) throw new Error(`Input exceeds the ${maxFiles} file cap`);
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      if (depth > 6) throw new Error('Folder nesting is too deep');
      for (const entry of fs.readdirSync(target, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.isSymbolicLink()) continue;
        walk(path.join(target, entry.name), depth + 1);
      }
      return;
    }
    if (!stat.isFile()) return;
    if (/\.zip$/i.test(target)) {
      for (const image of extractImagesFromZip(new Uint8Array(fs.readFileSync(target)))) {
        push(`${path.basename(target)}:${image.fileName}`, image.bytes);
      }
      return;
    }
    if (!isSupportedImageName(target)) return;
    const bytes = new Uint8Array(fs.readFileSync(target));
    push(target, bytes);
  };

  for (const input of inputs) walk(path.resolve(input), 0);
  return collected;
}

function printResults(results: ScanResult[]): void {
  const counts = new Map<string, number>();
  for (const result of results) {
    counts.set(result.status, (counts.get(result.status) ?? 0) + 1);
  }
  process.stdout.write(`Scanned ${results.length} file(s)\n`);
  for (const [status, count] of [...counts.entries()].sort()) {
    process.stdout.write(`  ${SCAN_STATUS_LABELS[status as ScanResult['status']]}: ${count}\n`);
  }
  process.stdout.write('\n');
  for (const result of results) {
    process.stdout.write(
      `${result.fileName}\t${SCAN_STATUS_LABELS[result.status]}\t${result.sha256Hex ?? ''}\n`,
    );
    for (const warning of result.warnings) process.stdout.write(`  ! ${warning}\n`);
    for (const error of result.errors) process.stdout.write(`  x ${error}\n`);
  }
  process.stdout.write(
    '\nReminder: visual similarity, missing watermarks, and invalid proofs are not theft determinations.\n',
  );
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const entries = loadManifests(options.manifestPaths);
  const items = collectInputs(options.inputs, options.maxFiles);
  if (items.length === 0) throw new Error('No supported images were found');

  const results = await scanBatch(items, entries, {
    detectWatermark: options.detectWatermark,
    perceptualThreshold: options.perceptualThreshold,
    decodeRaster: decodeRasterNode,
    onProgress: (processed, total, current) => {
      if (processed === total) return;
      process.stderr.write(`\rScanning ${processed + 1}/${total}: ${path.basename(current)}`.slice(0, 200));
    },
  });
  process.stderr.write('\n');
  printResults(results);

  if (options.jsonOut) {
    fs.writeFileSync(options.jsonOut, resultsToJson(results), 'utf8');
    process.stdout.write(`JSON written to ${options.jsonOut}\n`);
  }
  if (options.csvOut) {
    fs.writeFileSync(options.csvOut, resultsToCsv(results), 'utf8');
    process.stdout.write(`CSV written to ${options.csvOut}\n`);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `chm-scan: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
});
