/**
 * Copyright 2025 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as vscode from "vscode";
import * as fs from "fs/promises";
import * as path from "path";
import { KeyGenerationService } from "./keyGeneration";
import { VSCodeInteractionService } from "./vscodeInteraction";
import { CONFIG_SECTION, CONFIG_KEY_PRIVATE_KEY, GENERATE_KEY_COMMAND } from "../global/constants";

/**
 * Orchestrates key management tasks by coordinating the interaction service
 * and the key generation service with the VS Code workspace.
 */
export class KeyManagerController {

    private keyGenService: KeyGenerationService;
    private interactionService: VSCodeInteractionService;

    constructor(
        private context: vscode.ExtensionContext,
    ) {
        this.keyGenService = new KeyGenerationService();
        this.interactionService = new VSCodeInteractionService();
    }

    public async generateAndEncryptPrivateKey(): Promise<void> {
        const keyType = await this.interactionService.promptForKeyType();
        if (!keyType) {return;}

        const password = await this.interactionService.promptForPassphrase();
        if (password === null) {return;}

        const workspaceUri = this.interactionService.getWorkspacePath();
        if (!workspaceUri) {return;}

        const keyFilename = await this.interactionService.promptForKeyFilename(workspaceUri);
        if (!keyFilename) {return;}

        try {
            const privateKeyData = await this.keyGenService.createPrivateKey(password, keyType);
            const filePath = path.join(workspaceUri.fsPath, keyFilename);
            await fs.writeFile(filePath, privateKeyData);
            this.interactionService.showInfo(`Encrypted key saved at: ${filePath}`);

            await this.addPemToGitIgnore();

            if (await this.interactionService.askToUpdateDefaultKey()) {
                await this.updateKeyConfiguration(keyFilename);
            }
        } catch (err) {
            this.interactionService.showError(`Failed to generate or save private key: ${err}`);
        }
    }

    public async addPemToGitIgnore(): Promise<void> {
        const workspaceUri = this.interactionService.getWorkspacePath();
        if (!workspaceUri) {return;}

        const gitignorePath = path.join(workspaceUri.fsPath, ".gitignore");
        try {
            await fs.stat(gitignorePath);
        } catch (error) {
            this.interactionService.showWarning(".gitignore not found in workspace, make sure to add *.pem to it");
            return;
        }

        try {
            const content = await fs.readFile(gitignorePath, "utf-8");

            if (content.match(/^\*\.pem$/m)) {
                return; // Rule already exists
            }

            if (await this.interactionService.askToAddPemToGitignore()) {
                const newContent = content.trimEnd() + "\n\n# Ignore PEM certificate files\n*.pem\n";
                await fs.writeFile(gitignorePath, newContent);
                this.interactionService.showInfo("Successfully added *.pem to .gitignore.");
            }
        } catch (error) {
            this.interactionService.showError(`Failed to modify .gitignore file: ${error}`);
        }
    }

    private async updateKeyConfiguration(keyFilename: string): Promise<void> {
        await vscode.workspace
            .getConfiguration(CONFIG_SECTION)
            .update(CONFIG_KEY_PRIVATE_KEY, keyFilename, vscode.ConfigurationTarget.Workspace);
    }

    public async resolveSigningKey(): Promise<boolean> {
        const choice = await this.interactionService.offerInitialKeyGenerationChoice();

        switch (choice) {
            case "generate":
                await this.generateAndEncryptPrivateKey();
                return true;
            case "template":
                await this.openKeyIntegrationTemplate();
                return false;
            case "cancel":
            default:
                return false;
        }
    }

    private async openKeyIntegrationTemplate(): Promise<void> {
        try {
            const templatePath = path.join(
                this.context.extensionPath,
                "src", "templates", "ISigningStrategy.template.ts"
            );
            const templateContent = await fs.readFile(templatePath, "utf-8");

            const document = await vscode.workspace.openTextDocument({
                content: templateContent,
                language: "typescript",
            });
            await vscode.window.showTextDocument(document);
        } catch (err) {
            this.interactionService.showError(`Failed to open key integration template: ${err}`);
        }
    }

    public registerCommands(): void {
        const generateKeyCommand = vscode.commands.registerCommand(
            GENERATE_KEY_COMMAND,
            () => this.resolveSigningKey()
        );

        this.context.subscriptions.push(generateKeyCommand);
    }
}
