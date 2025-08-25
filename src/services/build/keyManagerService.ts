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

import * as vscode from 'vscode';
import { generateKeyPair } from 'node:crypto';
import path from 'node:path';
import { checkWorkspaceOpened } from '../global/helpers';
import { promisify } from 'node:util';
import { ConfigurationTarget } from 'vscode';
import { existsSync } from 'node:fs';

export class keyManagerService {
    private context: vscode.ExtensionContext;
    private generateKeyPairPromise = promisify(generateKeyPair);
    constructor(context: vscode.ExtensionContext) {
        this.context = context;
    }

    public async checkPrivateKey(): Promise<boolean> {
        const keyFilename = vscode.workspace
            .getConfiguration('iwa-studio')
            .get<string>('privateKeyName');

        if (!keyFilename) {
            vscode.window.showErrorMessage(
                "It seems you don't have your private key name specified, visit extension settings to update it."
            );
            return false;
        }

        const result = await vscode.workspace.findFiles(keyFilename);

        return result.length > 0;
    }

    private async updateKeyConfiguration(keyFilename: string) {
        const currentFilename = vscode.workspace
            .getConfiguration('iwa-studio')
            .get<string>('privateKeyName');

        if (currentFilename === keyFilename) {
            return;
        }

        const choices: string[] = ['Yes', 'No'];

        const result = await vscode.window.showQuickPick(choices, {
            canPickMany: false,
            title: 'Would you like to use this key as your default key?',
        });

        if (!result || result === choices[1]) {
            return;
        }

        await vscode.workspace
            .getConfiguration('iwa-studio')
            .update(
                'privateKeyName',
                keyFilename,
                ConfigurationTarget.Workspace /*Update keyFilename to this workspace only*/
            );
    }

    private async getPassphrase(): Promise<string | null> {
        const password = await vscode.window.showInputBox({
            title: 'Provide a strong password to encrypt your private_key (optional)',
            prompt: 'Leave this empty if you do not want to encrypt the key.',
            password: true,
            ignoreFocusOut: true,
        });

        if (password === undefined) {
            return null; 
        }

        if (password) {
            return password;
        }

        const choices = [
            'Yes, create key with no password',
            'No, let me cancel',
        ];
        const answer = await vscode.window.showQuickPick(choices, {
            title: 'You did not provide a password. The key will not be encrypted.',
            ignoreFocusOut: true,
        });

        if (answer === choices[0]) {
            return ''; 
        }

        return null; 
    }
    private async addPemQuestion(fileData: string, fileUri: vscode.Uri) {
        const questionChoices: string[] = ['Yes', 'No'];

        const answer = await vscode.window.showQuickPick(questionChoices, {
            canPickMany: false,
            title: 'Add *.pem to your .gitignore?',
            placeHolder:
                'This will prevent certificate files from being committed.',
        });

        if (!answer || answer === questionChoices[1]) {
            return;
        }

        if (answer === questionChoices[0]) {
            const newContent =
                fileData.trimEnd() +
                '\n\n# Ignore PEM certificate files\n*.pem\n';
            await vscode.workspace.fs.writeFile(
                fileUri,
                Buffer.from(newContent)
            );
            vscode.window.showInformationMessage(
                'Successfully added *.pem to .gitignore.'
            );
        }
    }

    public async addPemToGitIgnore() {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) {
            return;
        }
        const rootGitIgnoreUri = vscode.Uri.joinPath(
            workspaceFolders[0].uri,
            '.gitignore'
        );

        try {
            const fileContentBytes =
                await vscode.workspace.fs.readFile(rootGitIgnoreUri);
            const fileContentString =
                Buffer.from(fileContentBytes).toString('utf-8');
            const lines = fileContentString.split(/\r?\n/);

            for (const line of lines) {
                const trimmedLine = line.trim();
                if (trimmedLine.startsWith('#')) {
                    continue;
                }
                if (trimmedLine === '*.pem') {
                    return;
                }
            }

            await this.addPemQuestion(fileContentString, rootGitIgnoreUri);
        } catch (error) {
            vscode.window.showErrorMessage(
                `Failed to read or write to .gitignore file. Reason: ${error}`
            );
        }
    }

    private async getKeyFilename(
        workspacePath: string
    ): Promise<string | undefined> {
        let filename = await vscode.window.showInputBox({
            title: 'Enter your encrypted key filename',
            value: 'encrypted_key.pem',
            placeHolder: 'encrypted_key.pem',
        });

        if (!filename) {
            return;
        }

        if (existsSync(path.join(workspacePath, filename))) {
            const choices = ['Yes', 'No'];
            const result = await vscode.window.showQuickPick(choices, {
                title: 'That file alerady exists, are you sure you want to overwrite it?',
                canPickMany: false,
            });

            if (!result || result === choices[1]) {
                return this.getKeyFilename(workspacePath);
            }
        }

        return filename;
    }

    //We need to promisify it, as this function is not asynchronous by default
    public async generateAndEncryptPrivateKey(): Promise<void> {
        const password = await this.getPassphrase();

        if(password === null){
            vscode.window.showErrorMessage("IWA Studio: Key generation cancelled");
            return;
        }

        const workspacePath = checkWorkspaceOpened();
        if (!workspacePath) {
            return;
        }

        const keyFilename = await this.getKeyFilename(workspacePath);
        if (!keyFilename) {
            return;
        }

        const fileUri = vscode.Uri.file(path.join(workspacePath, keyFilename));

        try {
            const { privateKey } = await this.generateKeyPairPromise(
                'ed25519',
                {
                    publicKeyEncoding: {
                        type: 'spki',
                        format: 'pem',
                    },
                    privateKeyEncoding: {
                        type: 'pkcs8',
                        format: 'pem',
                        cipher: 'aes-256-cbc',
                        passphrase: password 
                    },
                }
            );

            await vscode.workspace.fs.writeFile(
                fileUri,
                Buffer.from(privateKey)
            );

            vscode.window.showInformationMessage(
                `IWA Studio: Encrypted Key saved at: ${fileUri}`
            );

            await this.addPemToGitIgnore();
            await this.updateKeyConfiguration(keyFilename);
        } catch (err) {
            vscode.window.showErrorMessage(
                `Failed to generate or save your private key, cause: ${err}`
            );
        }
    }

    private async openKeyIntegrationTemplate() {
        try {
            const templateUri = vscode.Uri.joinPath(
                this.context.extensionUri,
                'src',
                'templates',
                'ISigningStrategy.template.ts'
            );

            const templateContent =
                await vscode.workspace.fs.readFile(templateUri);

            const document = await vscode.workspace.openTextDocument({
                content: Buffer.from(templateContent).toString('utf8'),
                language: 'typescript',
            });

            await vscode.window.showTextDocument(document);
        } catch (err) {
            vscode.window.showErrorMessage(
                `Failed to open key integration template. Reason: ${err}`
            );
        }
    }

    /*
    Used during "npm run build" command
    return true if we proceed with build, false if otherwise
*/
    public async offerKeyGeneration(): Promise<boolean> {
        const choices: string[] = [
            'Generate private key',
            'Open key integration template',
            'Nothing',
        ];

        const result = await vscode.window.showQuickPick(choices, {
            canPickMany: false,
            title: "It seems you don't have a private key",
            placeHolder: 'What would you like to do?',
        });

        if (result === choices[0]) {
            await this.generateAndEncryptPrivateKey();
            return true;
        } else if (result === choices[1]) {
            await vscode.commands.executeCommand(
                'iwa-studio.openIntegrationTemplate'
            );
            return false;
        } else {
            return false;
        }
    }

    public registerCommands() {
        // The command now calls the instance method, avoiding closures and context passing issues.
        const generationDisposable = vscode.commands.registerCommand(
            'iwa-studio.generateKey',
            () => this.offerKeyGeneration()
        );
        const templateDisposable = vscode.commands.registerCommand(
            'iwa-studio.openIntegrationTemplate',
            () => this.openKeyIntegrationTemplate()
        );

        this.context.subscriptions.push(
            generationDisposable,
            templateDisposable
        );
    }
}

