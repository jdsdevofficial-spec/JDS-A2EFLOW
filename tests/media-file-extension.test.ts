import { describe, expect, it } from "vitest";
import { mediaFileExtension } from "../src/components/MediaView";

describe("media download extensions", () => {
  it("uses a supported URL extension and ignores query strings", () => {
    expect(mediaFileExtension("https://cdn.test/result.webp?token=abc", "image")).toBe("webp");
    expect(mediaFileExtension("https://cdn.test/clip.webm#preview", "video")).toBe("webm");
  });

  it("detects supported MIME types from data URLs", () => {
    expect(mediaFileExtension("data:image/jpeg;base64,AAAA", "image")).toBe("jpg");
    expect(mediaFileExtension("data:audio/ogg;charset=utf-8,hello", "audio")).toBe("ogg");
  });

  it("falls back safely when the extension is missing or conflicts with the media type", () => {
    expect(mediaFileExtension("https://cdn.test/download?id=42", "video")).toBe("mp4");
    expect(mediaFileExtension("https://cdn.test/image.mp4", "image")).toBe("png");
    expect(mediaFileExtension("data:application/octet-stream;base64,AAAA", "text")).toBe("txt");
  });
});
