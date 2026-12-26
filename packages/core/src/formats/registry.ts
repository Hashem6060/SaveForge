import type { SaveFormat } from "./save-format";

export interface Detection {
  readonly format: SaveFormat;
  readonly confidence: number;
}

export class FormatRegistry {
  readonly #formats = new Map<string, SaveFormat>();

  register(format: SaveFormat): void {
    if (this.#formats.has(format.id)) {
      throw new Error(`Save format "${format.id}" is already registered`);
    }
    this.#formats.set(format.id, format);
  }

  get(id: string): SaveFormat | undefined {
    return this.#formats.get(id);
  }

  list(): SaveFormat[] {
    return [...this.#formats.values()];
  }

  /**
   * Formats that recognise `bytes`, best first. Content decides the confidence;
   * the file name's extension only orders equal confidences, and remaining ties
   * keep registration order.
   */
  detect(bytes: Uint8Array, fileName = ""): Detection[] {
    const name = fileName.toLowerCase();

    return this.list()
      .map((format) => ({
        format,
        confidence: format.detect(bytes),
        extensionRank: Number(format.extensions.some((extension) => name.endsWith(extension))),
      }))
      .filter(({ confidence }) => confidence > 0)
      .sort((a, b) => b.confidence - a.confidence || b.extensionRank - a.extensionRank)
      .map(({ format, confidence }) => ({ format, confidence }));
  }
}
