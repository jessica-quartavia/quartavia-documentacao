import { buildPdfModel } from "../../../src/documentation/pdf-export.mjs";
import { displayName, folderLabel } from "../lib/display";
import type { AutomationDetail } from "../services/automations";
import type { PdfModel } from "./AutomationPdfDocument";

export function buildAutomationPdfModel(item: AutomationDetail, now = new Date()): PdfModel {
  return buildPdfModel(
    {
      ...item,
      displayName: displayName(item.name) || item.name,
      folderLabel: folderLabel(item.folder_name, item.platform),
    },
    { now }
  ) as PdfModel;
}

export async function exportAutomationPdf(item: AutomationDetail) {
  const model = buildAutomationPdfModel(item);
  const { pdf } = await import("@react-pdf/renderer");
  const { AutomationPdfDocument } = await import("./AutomationPdfDocument");
  const blob = await pdf(<AutomationPdfDocument model={model} />).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = model.filename;
  link.click();
  URL.revokeObjectURL(url);
  return model.filename;
}
