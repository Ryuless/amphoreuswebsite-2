import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { commandDefinitions } from './commands/index.js';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.DISCORD_GUILD_ID;

if (!token || !clientId) {
  console.error('Missing DISCORD_TOKEN or DISCORD_CLIENT_ID in bot/.env');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);
const body = commandDefinitions.map((cmd) => cmd.toJSON());

async function deploy() {
  try {
    console.log(`Deploying ${body.length} Amphoreus slash commands...`);
    if (guildId) {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
      console.log(`Successfully registered guild commands for guild ${guildId}.`);
    } else {
      await rest.put(Routes.applicationCommands(clientId), { body });
      console.log('Successfully registered global application commands.');
    }
  } catch (err) {
    console.error('Command deployment failed:', err);
    process.exit(1);
  }
}

deploy();
