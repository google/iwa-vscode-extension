import { KeyGenerationService } from "../../services/keyManagement/keyGeneration";
import { KeyManagerController } from "../../services/keyManagement/keyManagerController";
import { PrivateKeyType, VSCodeInteractionService } from "../../services/keyManagement/vscodeInteraction";
import * as assert from "assert";
import * as vscode from "vscode";
import * as sinon from "sinon";
import * as fs from "fs";
import * as path from "path";
import * as helpers from '../../services/global/helpers';


suite("Key management suite", async () => {

    let sandbox: sinon.SinonSandbox;
    let extensionContext: vscode.ExtensionContext;
    let keyGenService: KeyGenerationService;
    let keyManagerController: KeyManagerController;
    let keyManagerInteractionService: VSCodeInteractionService;
    let tempDir: string;
    const expectedHeader = "-----BEGIN ENCRYPTED PRIVATE KEY-----";;
    const expectedEnding = "-----END ENCRYPTED PRIVATE KEY-----";


    setup(async () => {
        sandbox = sinon.createSandbox();
        await vscode.extensions.getExtension('Google.iwa-studio')?.activate();
        extensionContext = (global as any).ExtensionContext;
        keyGenService = new KeyGenerationService();
        keyManagerController = new KeyManagerController(extensionContext);
        keyManagerInteractionService = new VSCodeInteractionService();
        tempDir = path.join(process.cwd(), "iwa-studio-tests-temp");
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir);
        }
    });

    teardown(async () => {
        sandbox.restore();
        if (fs.existsSync(tempDir)) {
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
    });

    //KeyGeneration.ts
    test("createPrivateKey of type ed25519 should return a valid key string", async () => {
        const encryptedKey = await keyGenService.createPrivateKey('test-password', PrivateKeyType.ED25519);
        const trimmedKey = encryptedKey.trim();

        assert.ok(
            trimmedKey.startsWith(expectedHeader),
            `Expected key to start with "${expectedHeader}"`
        );

        assert.ok(
            trimmedKey.endsWith(expectedEnding),
            `Expected key to end with "${expectedEnding}"`
        );


    });

    test("createPrivateKey of type p-256 should return a valid key string", async () => {
        const encryptedKey = await keyGenService.createPrivateKey('test-password', PrivateKeyType.P256);

        const trimmedKey = encryptedKey.trim();

        assert.ok(
            trimmedKey.startsWith(expectedHeader),
            `Expected key to start with "${expectedHeader}"`
        );

        assert.ok(
            trimmedKey.endsWith(expectedEnding),
            `Expected key to end with "${expectedEnding}"`
        );
    });

    //vscodeInteraction.ts
    test("promptForKeyFilename should return undefined if user cancels input", async () => {
        const inputBoxStub = sandbox.stub(vscode.window, 'showInputBox').resolves(undefined);
        const fakeUri = vscode.Uri.file(tempDir);

        const keyFilename = await keyManagerInteractionService.promptForKeyFilename(fakeUri);

        assert.strictEqual(keyFilename, undefined, "keyFilename should be undefined");
    });

    test("promptForKeyFilename should call askToOverwrite() when this filename is alerady present.", async () => {
        const inputBoxStub = sandbox.stub(vscode.window, 'showInputBox').resolves('key_filename.pem');
        const fileExistsStub = sandbox.stub(keyManagerInteractionService, 'fileExists').resolves(true);
        const askToOverwriteStub = sandbox.stub(keyManagerInteractionService, 'askToOverwrite').resolves(true);
        const fakeUri = vscode.Uri.file(tempDir);


        const keyFilename = await keyManagerInteractionService.promptForKeyFilename(fakeUri);

        sinon.assert.calledOnce(askToOverwriteStub);
        assert.strictEqual(keyFilename, 'key_filename.pem');
    });

    test("promptForPassphrase should return undefined when canceled", async () => {
        const inputBoxStub = sandbox.stub(vscode.window, 'showInputBox').resolves(undefined);
        const passphrase = await keyManagerInteractionService.promptForPassphrase();

        assert.strictEqual(passphrase, undefined);
    });

    test("promptForPassphrase should return a password", async () => {
        const fake_password = 'fake_password';
        const inputBoxStub = sandbox.stub(vscode.window, 'showInputBox').resolves(fake_password);
        const password = await keyManagerInteractionService.promptForPassphrase();

        assert.strictEqual(password, fake_password);
    });

    test("resolveSigningKey should call generateAndEncryptPrivateKey in case of generate choice", async () => {
        sandbox.stub(vscode.window, 'showQuickPick').resolves('Generate private key' as any);
        const generateAndEncryptPrivateKeyStub = sandbox.stub(keyManagerController, 'generateAndEncryptPrivateKey');

        await keyManagerController.resolveSigningKey();

        sinon.assert.calledOnce(generateAndEncryptPrivateKeyStub);
    });

    test("resolveSigningKey should call openKeyIntegrationTemplate in case of template choice", async () => {
        sandbox.stub(vscode.window, 'showQuickPick').resolves('Open key integration template' as any);
        const openIntegrationTemplateStub = sandbox.stub(keyManagerController, 'openKeyIntegrationTemplate');

        await keyManagerController.resolveSigningKey();

        sinon.assert.calledOnce(openIntegrationTemplateStub);

    });

    test("openKeyIntegrationTemplate should open a text document with some content", async () => {
        const readFileStub = sandbox.stub(fs.promises, 'readFile').resolves('dummy content');
        const openTextDocumentStub = sandbox.stub(vscode.workspace, 'openTextDocument').resolves({} as any);
        const showTextDocumentStub = sandbox.stub(vscode.window, 'showTextDocument').resolves();

        await keyManagerController.openKeyIntegrationTemplate();

        sinon.assert.calledOnce(readFileStub);
        sinon.assert.calledOnce(openTextDocumentStub);
        sinon.assert.calledOnce(showTextDocumentStub);
    });

    test("addPemToGitIgnore happy path - creates .gitignore and adds entry", async () => {
        const workspaceUri = vscode.Uri.file(tempDir);
        sandbox.stub(helpers, 'checkWorkspaceOpened').returns(workspaceUri);

        const childProcess = await import("child_process");
        const execSyncStub = sandbox.stub(require('child_process'), "execSync").throws({ code: 1 });

        const quickPickStub = sandbox.stub(vscode.window, 'showQuickPick').resolves("Yes" as any);

        await keyManagerController.addPemToGitIgnore();

        sinon.assert.calledOnce(execSyncStub);
        sinon.assert.calledOnce(quickPickStub);

        const gitignorePath = path.join(tempDir, ".gitignore");
        const gitignoreContent = fs.readFileSync(gitignorePath, 'utf-8');
        const expectedContent = "\n\n# Ignore PEM certificate files\n*.pem\n";
        assert.strictEqual(gitignoreContent, expectedContent);
    });

    test("addPemToGitIgnore should not prompt if .pem is already ignored", async () => {
        const workspaceUri = vscode.Uri.file(tempDir);
        sandbox.stub(helpers, 'checkWorkspaceOpened').returns(workspaceUri);

        // Stub execSync to succeed, indicating that *.pem is already ignored.
        const execSyncStub = sandbox.stub(require('child_process'), 'execSync').returns(Buffer.from('')); 

        const quickPickStub = sandbox.stub(vscode.window, 'showQuickPick');

        await keyManagerController.addPemToGitIgnore();

        sinon.assert.calledOnce(execSyncStub);
        // The key assertion: the user is not prompted.
        sinon.assert.notCalled(quickPickStub);
    });

    test("generateAndEncryptPrivateKey should create and save an encrypted key", async() =>{
        const workspaceUri = vscode.Uri.file(tempDir);
        const keyFilename = "encrypted_key.pem";

        const checkWorkspaceOpenedStub = sandbox.stub(helpers, 'checkWorkspaceOpened').returns(workspaceUri);
        const addPemToGitignoreStub = sandbox.stub(keyManagerController,'addPemToGitIgnore');

        const showQuickPickStub = sandbox.stub(vscode.window, 'showQuickPick').resolves(PrivateKeyType.ED25519 as any);
        const inputBoxStub = sandbox.stub(vscode.window, 'showInputBox').resolves(keyFilename);

        await keyManagerController.generateAndEncryptPrivateKey();

        const savedKeyPath = path.join(workspaceUri.fsPath, keyFilename);
        const fileExists = fs.existsSync(savedKeyPath);

        const fileContent = await fs.promises.readFile(savedKeyPath, 'utf-8');
        const fileContentTrim = fileContent.trim();


        assert.ok(
            fileContentTrim.startsWith(expectedHeader),
            `Encrypted key should start with ${expectedHeader}`
        );

        assert.ok(
            fileContentTrim.endsWith(expectedEnding),
            `Encrypted key should end with ${expectedEnding}`
        );

        assert.strictEqual(fileExists, true, "Private key file was not saved");
    });
});