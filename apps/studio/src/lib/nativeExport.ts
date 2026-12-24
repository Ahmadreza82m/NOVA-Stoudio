import type { NovaProject } from "@nova/project-core";
import { generateAndroidProject } from "@nova/nova-codegen";
import JSZip from "jszip";
import { assetRepository } from "./projectRepository";

/** Gradle wrapper assets that ship with every generated project so it builds with ./gradlew. */
const WRAPPER_FILES = [
  ["gradle-wrapper/gradlew", "gradlew"],
  ["gradle-wrapper/gradlew.bat", "gradlew.bat"],
  ["gradle-wrapper/gradle/wrapper/gradle-wrapper.properties", "gradle/wrapper/gradle-wrapper.properties"],
  ["gradle-wrapper/gradle/wrapper/gradle-wrapper.jar", "gradle/wrapper/gradle-wrapper.jar"]
] as const;

export function nativeZipFileName(project: NovaProject): string {
  return `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "nova-project"}-android.zip`;
}

/**
 * Generate the native Android project and package it with the Gradle wrapper.
 * This is the single implementation shared by the dashboard download and the
 * Code Studio download button, so both always produce the same archive.
 */
/** Read every stored image asset so the exported project renders real drawables. */
async function collectImageAssets(project: NovaProject): Promise<Record<string, Uint8Array>> {
  const imageAssets: Record<string, Uint8Array> = {};
  for (const resource of project.resources) {
    if (resource.kind !== "image") continue;
    try {
      const blob = await assetRepository.get(resource.id);
      if (blob) imageAssets[resource.id] = new Uint8Array(await blob.arrayBuffer());
    } catch {
      // A missing blob keeps the empty-box fallback instead of failing the export.
    }
  }
  return imageAssets;
}

export async function buildNativeProjectZip(
  project: NovaProject,
  baseUrl: string,
  imageAssetsOverride?: Record<string, Uint8Array>
): Promise<{ blob: Blob; files: ReturnType<typeof generateAndroidProject> }> {
  const files = generateAndroidProject(project, { imageAssets: imageAssetsOverride ?? await collectImageAssets(project) });
  const zip = new JSZip();
  for (const file of files) zip.file(file.path, file.binary ?? file.content);
  const wrapperEntries = await Promise.all(WRAPPER_FILES.map(async ([assetPath, zipPath]) => {
    const response = await fetch(`${baseUrl}${assetPath}`);
    if (!response.ok) throw new Error(`Gradle wrapper asset missing (${assetPath}).`);
    return [zipPath, await response.arrayBuffer()] as const;
  }));
  for (const [zipPath, data] of wrapperEntries) {
    zip.file(zipPath, data, { unixPermissions: zipPath === "gradlew" ? 0o755 : 0o644 });
  }
  const blob = await zip.generateAsync({ type: "blob" });
  return { blob, files };
}

/** Trigger a browser download for a generated blob and release its object URL afterwards. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Copy text to the clipboard, falling back to a hidden textarea when the async API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the synchronous fallback below
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
