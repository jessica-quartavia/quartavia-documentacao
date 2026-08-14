declare module "../../../src/documentation/pdf-export.mjs" {
  export function buildPdfModel(
    item: Record<string, unknown>,
    options?: { now?: Date }
  ): {
    filename: string;
    title: string;
    meta: Array<{ label: string; value: string }>;
    sections: Array<
      | { title: string; type: "text"; body: string }
      | { title: string; type: "list" | "flow"; items: string[] }
    >;
    exportedAtLabel: string;
    footer: string;
  };

  export function sanitizePdfFilename(platform: string, name: string): string;
}
