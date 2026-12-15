import { describe, expect, it } from 'vitest';
import { mediaKind } from '../../src/core/collect/media';

describe('stored media classification', () => {
  it('classifies direct video, GIF and still image URLs without network access', () => {
    expect(mediaKind('https://media.example.org/clip.mp4')).toBe('video');
    expect(mediaKind('https://media.example.org/clip.WEBM?name=large')).toBe('video');
    expect(mediaKind('https://media.example.org/file?format=mp4')).toBe('video');
    expect(mediaKind('https://media.example.org/animation.gif')).toBe('gif');
    expect(mediaKind('https://media.example.org/file?format=gif')).toBe('gif');
    expect(mediaKind('https://media.example.org/artwork.jpg')).toBe('image');
    expect(mediaKind('https://media.example.org/artwork')).toBe('image');
    expect(mediaKind('not a url')).toBe('image');
  });
});
