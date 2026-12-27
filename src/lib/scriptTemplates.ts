// Raw deployable scripts mirrored from /schema.sql and /Code.gs for 1-click copy/download inside Admin Setup Drawer.
import schemaRaw from '../../schema.sql?raw';
import codeGsRaw from '../../Code.gs?raw';

export const SCHEMA_SQL_SOURCE: string = schemaRaw;
export const CODE_GS_SOURCE: string = codeGsRaw;

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
