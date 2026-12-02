/**
 * Minimal 8x8 DCT-II / inverse DCT used by the Hydra Shield watermark.
 *
 * The transform is orthonormal (the same normalization JPEG uses), which keeps
 * coefficient magnitudes comparable to JPEG quantisation tables and makes the
 * QIM watermark survive ordinary re-encoding far better than LSB steganography.
 */

const SIZE = 8;
const PIXELS = SIZE * SIZE;

const COS = (() => {
  const table = new Float64Array(PIXELS);
  for (let u = 0; u < SIZE; u++) {
    for (let x = 0; x < SIZE; x++) {
      table[u * SIZE + x] = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * SIZE));
    }
  }
  return table;
})();

const ONE_OVER_SQRT2 = Math.SQRT1_2;

export function forwardDct8(input: ArrayLike<number>, output: Float64Array): void {
  const tmp = new Float64Array(PIXELS);
  for (let y = 0; y < SIZE; y++) {
    const row = y * SIZE;
    for (let u = 0; u < SIZE; u++) {
      let sum = 0;
      for (let x = 0; x < SIZE; x++) {
        sum += input[row + x]! * COS[u * SIZE + x]!;
      }
      tmp[row + u] = sum * (u === 0 ? ONE_OVER_SQRT2 : 1);
    }
  }
  for (let x = 0; x < SIZE; x++) {
    for (let v = 0; v < SIZE; v++) {
      let sum = 0;
      for (let y = 0; y < SIZE; y++) {
        sum += tmp[y * SIZE + x]! * COS[v * SIZE + y]!;
      }
      output[v * SIZE + x] = 0.25 * sum * (v === 0 ? ONE_OVER_SQRT2 : 1);
    }
  }
}

export function inverseDct8(input: Float64Array, output: Float64Array): void {
  const tmp = new Float64Array(PIXELS);
  for (let y = 0; y < SIZE; y++) {
    const row = y * SIZE;
    for (let x = 0; x < SIZE; x++) {
      let sum = 0;
      for (let u = 0; u < SIZE; u++) {
        sum += (u === 0 ? ONE_OVER_SQRT2 : 1) * input[row + u]! * COS[u * SIZE + x]!;
      }
      tmp[row + x] = sum;
    }
  }
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let sum = 0;
      for (let v = 0; v < SIZE; v++) {
        sum += (v === 0 ? ONE_OVER_SQRT2 : 1) * tmp[v * SIZE + x]! * COS[v * SIZE + y]!;
      }
      output[y * SIZE + x] = 0.25 * sum;
    }
  }
}

export const DCT_BLOCK_SIZE = SIZE;
