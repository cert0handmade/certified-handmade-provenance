import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { encodeCanonicalRgba8ToPng } from '../../src/core/image/pngCodec';
import {
  enumerateInputs,
  loadDescriptor,
  loadManifests,
  runCli,
  type CliIo,
} from '../../src/core/scanner/cli';
import {
  RESOURCE_BUDGET,
  ResourceBudgetError,
  type ScannerResourceBudget,
} from '../../src/core/scanner/resourceBudget';

const tinyPng = encodeCanonicalRgba8ToPng({
  width: 2,
  height: 2,
  data: new Uint8Array(16).fill(255),
});

let dir = '';

function writeFile(name: string, bytes: Uint8Array | string): string {
  const filePath = path.join(dir, name);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, bytes);
  return filePath;
}

function budgetWith(overrides: Partial<ScannerResourceBudget>): ScannerResourceBudget {
  return { ...RESOURCE_BUDGET, ...overrides };
}

function silentIo(): CliIo & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: (text) => out.push(text), stderr: (text) => err.push(text) };
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chm-scan-cli-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('CLI input enumeration and budgets', () => {
  it('scans a folder one image at a time', async () => {
    writeFile('a.png', tinyPng);
    writeFile('nested/b.png', tinyPng);
    writeFile('notes.txt', 'ignore');
    const io = silentIo();
    const results = await runCli(['--no-watermark', dir], io);
    expect(results).toHaveLength(2);
    for (const result of results) {
      expect(result.sha256Hex).toHaveLength(64);
      expect(result.status).not.toBe('error');
    }
    expect(io.out.join('')).toContain('Scanned 2 file(s)');
  });

  it('expands ZIP inputs through the validated importer', async () => {
    const archive = zipSync({ 'art/a.png': tinyPng, 'readme.txt': new TextEncoder().encode('x') });
    const zipPath = writeFile('bundle.zip', archive);
    const io = silentIo();
    const results = await runCli(['--no-watermark', zipPath], io);
    expect(results).toHaveLength(1);
    expect(results[0]!.fileName).toBe('bundle.zip:art/a.png');
  });

  it('rejects an image larger than the budget before readFileSync', () => {
    const filePath = writeFile('big.png', new Uint8Array(32));
    const descriptor = enumerateInputs([filePath])[0]!;
    try {
      loadDescriptor(descriptor, 10, budgetWith({ imageMaxFileBytes: 8 }));
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(ResourceBudgetError);
      expect((error as ResourceBudgetError).code).toBe('image-bytes');
      expect((error as ResourceBudgetError).message).toMatch(/limit/i);
    }
  });

  it('rejects ZIP archives and per-archive sizes before extraction', () => {
    const archive = zipSync({ 'a.png': tinyPng });
    const zipPath = writeFile('bundle.zip', archive);
    const descriptor = enumerateInputs([zipPath])[0]!;
    expect(descriptor.kind).toBe('zip');
    expect(() => loadDescriptor(descriptor, 10, budgetWith({ archiveMaxBytes: 8 }))).toThrow(
      /bundle\.zip exceeds|archive exceeds/i,
    );
    expect(() =>
      loadDescriptor(descriptor, 10, budgetWith({ archiveMaxDecompressedBytes: 16 })),
    ).toThrow(/budget/i);
  });

  it('caps enumerated inputs and skips symlinks', () => {
    writeFile('a.png', tinyPng);
    writeFile('b.png', tinyPng);
    fs.symlinkSync(path.join(dir, 'a.png'), path.join(dir, 'link.png'));
    const descriptors = enumerateInputs([dir], 2);
    expect(descriptors.map((descriptor) => path.basename(descriptor.absolutePath))).toEqual([
      'a.png',
      'b.png',
    ]);
    expect(descriptors.some((descriptor) => descriptor.absolutePath.endsWith('link.png'))).toBe(
      false,
    );
    expect(() => enumerateInputs([dir], 1)).toThrow(/file cap/);
  });

  it('checks manifest file size and entry count before parsing', () => {
    const manifestPath = writeFile(
      'manifests.json',
      JSON.stringify({ entries: [{ sha256Hex: 'a'.repeat(64) }] }),
    );
    expect(loadManifests([manifestPath])).toHaveLength(1);

    try {
      loadManifests([manifestPath], budgetWith({ manifestMaxFileBytes: 8 }));
      throw new Error('expected rejection');
    } catch (error) {
      expect((error as ResourceBudgetError).code).toBe('manifest-bytes');
    }

    const multiPath = writeFile(
      'multi.json',
      JSON.stringify({
        entries: [
          { sha256Hex: 'a'.repeat(64) },
          { sha256Hex: 'b'.repeat(64) },
          { sha256Hex: 'c'.repeat(64) },
        ],
      }),
    );
    expect(() => loadManifests([multiPath], budgetWith({ manifestMaxEntries: 2 }))).toThrow(
      /entries/i,
    );
  });

  it('caps too many manifest files', () => {
    const first = writeFile(
      'one.json',
      JSON.stringify({ entries: [{ sha256Hex: 'a'.repeat(64) }] }),
    );
    expect(() => loadManifests([first, first], budgetWith({ manifestMaxFiles: 1 }))).toThrow(
      /manifest files/i,
    );
  });
});
