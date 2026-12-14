import { dirname, join } from "node:path";
import {
  DomainInvariantError,
  ValidationError,
} from "../../../shared/domain/errors.ts";

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function matchesMagicBytes(mimeType: string, bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  switch (mimeType) {
    case "application/pdf":
      return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 &&
        bytes[3] === 0x46; // %PDF
    case "image/png":
      return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
        bytes[3] === 0x47;
    case "image/jpeg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/webp":
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    default:
      return false;
  }
}

export class LocalAttachmentStorage {
  constructor(private readonly baseDir: string) {}

  async save(params: {
    organizationId: string;
    entryId: string;
    attachmentId: string;
    mimeType: string;
    bytes: Uint8Array;
  }): Promise<string> {
    if (!ALLOWED_MIME_TYPES.has(params.mimeType)) {
      throw new ValidationError(
        "Tipo de arquivo não permitido. Utilize PDF, PNG, JPEG ou WEBP.",
      );
    }
    if (
      params.bytes.byteLength === 0 ||
      params.bytes.byteLength > MAX_ATTACHMENT_SIZE_BYTES
    ) {
      throw new DomainInvariantError(
        "O anexo deve ter entre 1 byte e 10 MB.",
      );
    }
    if (!matchesMagicBytes(params.mimeType, params.bytes)) {
      throw new ValidationError(
        "Assinatura do arquivo não corresponde ao tipo MIME informado.",
      );
    }

    const storageKey = join(
      params.organizationId,
      params.entryId,
      params.attachmentId,
    );
    const fullPath = join(this.baseDir, storageKey);
    await Deno.mkdir(dirname(fullPath), { recursive: true });
    await Deno.writeFile(fullPath, params.bytes);
    return storageKey;
  }

  async read(storageKey: string): Promise<Uint8Array> {
    const fullPath = join(this.baseDir, storageKey);
    return await Deno.readFile(fullPath);
  }

  async delete(storageKey: string): Promise<void> {
    const fullPath = join(this.baseDir, storageKey);
    try {
      await Deno.remove(fullPath);
    } catch (error) {
      if (!(error instanceof Deno.errors.NotFound)) {
        throw error;
      }
    }
  }
}
