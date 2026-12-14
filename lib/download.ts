export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function filenameFromResponse(response: Response, fallback: string) {
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/i);
  return match?.[1] ?? fallback;
}

export async function downloadResponse(response: Response, fallback: string) {
  if (!response.ok) {
    const message = await response.text();
    throw new Error(
      message || "Não foi possível gerar o arquivo. Tente novamente.",
    );
  }

  const blob = await response.blob();
  downloadBlob(blob, filenameFromResponse(response, fallback));
}
