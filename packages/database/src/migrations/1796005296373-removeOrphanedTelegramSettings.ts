import { QueryInterface } from 'sequelize';

// Removing the Telegram integration left these keys with no schema entry and no reader. The admin
// panel masks only the secrets the schema declares, so a stored bot token or webhook secret showed
// in the JSON editor as its ciphertext.
export async function up(query: QueryInterface): Promise<void> {
  // BACKWARD INCOMPATIBLE: earlier releases still read these rows, and run with Telegram
  // unconfigured and its two tasks on their default schedules once the rows are gone
  await query.sequelize.query(`
    DELETE FROM settings
    WHERE key LIKE 'integrations.telegram.%'
       OR key LIKE 'schedules.patientTelegramCommunicationProcessor.%'
       OR key LIKE 'schedules.vaccinationReminderProcessor.%'
  `);
}

export async function down(): Promise<void> {
  // DESTRUCTIVE: the deleted rows are not restored, so the bot token, webhook and task schedules
  // have to be entered again
}
