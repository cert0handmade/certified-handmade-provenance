declare module 'jpeg-js' {
  export interface RawImageData {
    data: Uint8Array;
    width: number;
    height: number;
  }
  export interface DecodedImage {
    data: Uint8Array;
    width: number;
    height: number;
  }
  export function encode(image: RawImageData, quality?: number): DecodedImage;
  export function decode(data: Uint8Array, options?: Record<string, unknown>): DecodedImage;
  const jpeg: {
    encode: typeof encode;
    decode: typeof decode;
  };
  export default jpeg;
}
