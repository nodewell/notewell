// Where a linked folder leads (backlog.md 4.1). The one module here that uses Node's fs, and only
// `realpath`: VS Code has no API to resolve a link. source-rules.test.ts pins both.
import { realpath } from 'node:fs/promises';
import * as vscode from 'vscode';
import { pathId } from './project.ts';

/** The folder that `folder` leads to when it, or a folder above it, is a link; undefined for none. */
export async function linkTarget(folder: vscode.Uri): Promise<vscode.Uri | undefined> {
  if (folder.scheme !== 'file') return undefined;
  try {
    const target = vscode.Uri.file(await realpath(folder.fsPath));
    return pathId(target) === pathId(folder) ? undefined : target;
  } catch {
    return undefined;
  }
}
