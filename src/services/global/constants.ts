import * as packageJson from '../../../package.json';

export const CONFIG_SECTION = packageJson.name;

export const CREATE_NEW_COMMAND = packageJson.contributes.commands[0].command;
export const DEV_SERVER_COMMAND = packageJson.contributes.commands[1].command;
export const BUILD_COMMAND = packageJson.contributes.commands[2].command;
export const GENERATE_KEY_COMMAND = packageJson.contributes.commands[3].command;

//Cant really extract the keys, so these have to stay hardcoded
export const CONFIG_KEY_PRIVATE_KEY = 'privateKeyName';
export const CONFIG_DEV_COMMAND = 'devServerScript';
export const CONFIG_BUILD_COMMAND = 'buildScript';
