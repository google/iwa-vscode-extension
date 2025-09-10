/**
 * Copyright 2025 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import * as shell from "shelljs";
import { CONFIG_KEY_PRIVATE_KEY, CONFIG_SECTION } from "./constants";

export function changeWorkspace(path: string) {
    let uri = vscode.Uri.file(path);
    vscode.commands.executeCommand("vscode.openFolder", uri);
}

export function verifyNpmInstalled(): boolean {
    if (!shell.which("npm")) {
        vscode.window.showErrorMessage(
            "IWA Studio: This command requires npm. Install npm at https://www.npmjs.com/"
        );
        return false;
    }

    return true;
}

export function checkWorkspaceOpened() {
    const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspacePath) {
        vscode.window.showErrorMessage(
            'No workspace detected. Please open your IWA project folder.'
        );
        return;
    }

    return workspacePath;
}

export enum CheckPrivateKeyStatus {
  Success,
  KeyNotSpecified,
  NoWorkspace,
  KeyNotFound,
}

export interface CheckPrivateKeyResult {
  status: CheckPrivateKeyStatus;
}

export async function checkPrivateKey(): Promise<CheckPrivateKeyResult> {
  const openSettingsAction = 'Open Settings';
  const keyFilename = vscode.workspace
    .getConfiguration(CONFIG_SECTION)
    .get<string>(CONFIG_KEY_PRIVATE_KEY);

  if (!keyFilename) {
    const actionResult = await vscode.window.showErrorMessage(
      'IWA Studio: Private key name not specified, visit extension settings to update it.',
      openSettingsAction
    );

    if (actionResult === openSettingsAction) {
      vscode.commands.executeCommand(
        'workbench.action.openWorkspaceSettings',
        CONFIG_SECTION
      );
    }

    return { status: CheckPrivateKeyStatus.KeyNotSpecified };
  }

  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders) {
    vscode.window.showErrorMessage('No workspace folder is open.');
    return { status: CheckPrivateKeyStatus.NoWorkspace };
  }
  const workspaceRoot = workspaceFolders[0].uri.fsPath;
  const filePath = path.join(workspaceRoot, keyFilename);

  try {
    await fs.promises.stat(filePath);
    return { status: CheckPrivateKeyStatus.Success };
  } catch (error) {
    vscode.window.showErrorMessage(`IWA Studio: Could not locate private key file, error: ${error}`);
    return { status: CheckPrivateKeyStatus.KeyNotFound };
  }
}