import { describe, expect, it } from "vitest";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
  formatFileSize,
  isProductImageMime,
  matchesMagicNumber,
  partitionProductImageFiles,
  productImageAcceptAttribute,
  productImageStorageKey,
  validateAltText,
} from "@/modules/catalog/image-upload";

/**
 * State 10 — drop-zone rules, exercised without a browser, a database, or
 * storage. Every limit the UI shows and the API enforces is decided by these
 * functions, so a change here is a change to both surfaces.
 */

const png = { name: "hoodie.png", type: "image/png", size: 1_024 };
const jpeg = { name: "hoodie-front.jpg", type: "image/jpeg", size: 2_048 };
const webp = { name: "detail.webp", type: "image/webp", size: 3_072 };

describe("drop zone: accepted types", () => {
  it("accepts exactly the four image formats the route allows", () => {
    expect(PRODUCT_IMAGE_TYPES_UNDER_TEST()).toEqual([
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/avif",
    ]);
    for (const mime of PRODUCT_IMAGE_TYPES_UNDER_TEST()) {
      expect(isProductImageMime(mime)).toBe(true);
    }
  });

  it("rejects other declared types, including the ones people try", () => {
    for (const mime of ["image/gif", "image/svg+xml", "application/pdf", "text/plain", ""]) {
      expect(isProductImageMime(mime), mime).toBe(false);
    }
  });

  it("builds the native accept attribute from the same list (one source)", () => {
    expect(productImageAcceptAttribute()).toBe("image/png,image/jpeg,image/webp,image/avif");
  });
});

function PRODUCT_IMAGE_TYPES_UNDER_TEST(): string[] {
  return productImageAcceptAttribute().split(",");
}

describe("drop zone: partitioning a drop", () => {
  it("accepts a clean multi-file drop in order", () => {
    const { accepted, rejected } = partitionProductImageFiles([png, jpeg, webp], {
      existingCount: 0,
    });
    expect(rejected).toEqual([]);
    expect(accepted.map((entry) => entry.file.name)).toEqual([
      "hoodie.png",
      "hoodie-front.jpg",
      "detail.webp",
    ]);
    expect(accepted.map((entry) => entry.mime)).toEqual(["image/png", "image/jpeg", "image/webp"]);
  });

  it("rejects a non-image with a named reason instead of dropping it silently", () => {
    const { accepted, rejected } = partitionProductImageFiles(
      [png, { name: "invoice.pdf", type: "application/pdf", size: 10 }],
      { existingCount: 0 },
    );
    expect(accepted).toHaveLength(1);
    expect(rejected).toEqual([
      { file: { name: "invoice.pdf", type: "application/pdf", size: 10 }, reason: "type" },
    ]);
  });

  it("rejects a file over the size ceiling and keeps the boundary file", () => {
    const atLimit = { name: "exact.png", type: "image/png", size: PRODUCT_IMAGE_MAX_BYTES };
    const overLimit = {
      name: "huge.png",
      type: "image/png",
      size: PRODUCT_IMAGE_MAX_BYTES + 1,
    };
    const { accepted, rejected } = partitionProductImageFiles([atLimit, overLimit], {
      existingCount: 0,
    });
    expect(accepted.map((entry) => entry.file.name)).toEqual(["exact.png"]);
    expect(rejected.map((entry) => entry.reason)).toEqual(["size"]);
  });

  it("rejects an empty file", () => {
    const { rejected } = partitionProductImageFiles(
      [{ name: "broken.png", type: "image/png", size: 0 }],
      { existingCount: 0 },
    );
    expect(rejected.map((entry) => entry.reason)).toEqual(["empty"]);
  });

  it("does not upload the same file twice in one drop or against the gallery", () => {
    const { accepted, rejected } = partitionProductImageFiles([png, png, jpeg], {
      existingCount: 1,
      existingNames: new Set(["hoodie-front.jpg"]),
    });
    expect(accepted.map((entry) => entry.file.name)).toEqual(["hoodie.png"]);
    expect(rejected.map((entry) => entry.reason)).toEqual(["duplicate", "duplicate"]);
  });

  it("names the count limit on every file past the ceiling", () => {
    const files = Array.from({ length: 3 }, (_, index) => ({
      name: `photo-${index}.png`,
      type: "image/png",
      size: 100,
    }));
    const { accepted, rejected } = partitionProductImageFiles(files, {
      existingCount: PRODUCT_IMAGE_MAX_COUNT - 1,
    });
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(2);
    expect(rejected.every((entry) => entry.reason === "count")).toBe(true);
  });

  it("accepts nothing when the product is already at the ceiling", () => {
    const { accepted, rejected } = partitionProductImageFiles([png], {
      existingCount: PRODUCT_IMAGE_MAX_COUNT,
    });
    expect(accepted).toEqual([]);
    expect(rejected.map((entry) => entry.reason)).toEqual(["count"]);
  });

  it("reports the first failing rule per file, not all of them", () => {
    // A 0-byte PDF is both empty and the wrong type; the reason must be stable so
    // the copy cannot change between two identical drops.
    const { rejected } = partitionProductImageFiles(
      [{ name: "x.pdf", type: "application/pdf", size: 0 }],
      { existingCount: 0 },
    );
    expect(rejected.map((entry) => entry.reason)).toEqual(["empty"]);
  });
});

describe("drop zone: server-side magic-number check", () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const webpBytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  const avifBytes = new Uint8Array([
    0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
  ]);

  it.each([
    ["image/png", pngBytes],
    ["image/jpeg", jpegBytes],
    ["image/webp", webpBytes],
    ["image/avif", avifBytes],
  ] as const)("accepts %s bytes", (mime, bytes) => {
    expect(matchesMagicNumber(mime, bytes)).toBe(true);
  });

  it("rejects a renamed non-image even when the client claims PNG", () => {
    const elf = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]);
    expect(matchesMagicNumber("image/png", elf)).toBe(false);
  });

  it("rejects a real PNG declared as JPEG (type and bytes disagree)", () => {
    expect(matchesMagicNumber("image/jpeg", pngBytes)).toBe(false);
  });

  it("rejects an unlisted type without throwing", () => {
    expect(matchesMagicNumber("image/svg+xml", pngBytes)).toBe(false);
  });

  it("rejects a truncated payload without reading past the end", () => {
    expect(matchesMagicNumber("image/png", new Uint8Array([0x89]))).toBe(false);
  });
});

describe("drop zone: storage key", () => {
  it("scopes the key to the product and derives the extension from the MIME", () => {
    const key = productImageStorageKey(
      "550e8400-e29b-41d4-a716-446655440000",
      "My Hoodie (front).JPEG",
      "image/jpeg",
      1_700_000_000_000,
      "abc123",
    );
    expect(key).toBe(
      "products/550e8400-e29b-41d4-a716-446655440000/1700000000000-abc123-my-hoodie-front.jpg",
    );
  });

  it("never produces an empty basename", () => {
    expect(productImageStorageKey("p1", "!!!.png", "image/png", 1, "u")).toBe(
      "products/p1/1-u-image.png",
    );
  });

  it("separates two same-named uploads that land in the same millisecond", () => {
    // Timestamp alone is not unique; without the random segment the second
    // PutObject would silently replace the first while both rows pointed at it.
    const a = productImageStorageKey("p1", "image.png", "image/png", 1, "aaa");
    const b = productImageStorageKey("p1", "image.png", "image/png", 1, "bbb");
    expect(a).not.toBe(b);
  });

  it("keeps versions distinct so an upload cannot overwrite an earlier object", () => {
    const first = productImageStorageKey("p1", "a.png", "image/png", 1);
    const second = productImageStorageKey("p1", "a.png", "image/png", 2);
    expect(first).not.toBe(second);
  });
});

describe("drop zone: formatting and alt text", () => {
  it("formats sizes the way the limit copy reads", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(4_096)).toBe("4 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("enforces the alt-text ceiling that matches the column width", () => {
    expect(validateAltText("a".repeat(255))).toBeNull();
    expect(validateAltText("a".repeat(256))).toBe("alt_length");
  });
});
