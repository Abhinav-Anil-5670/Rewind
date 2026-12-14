// Map Node SQLite result names and transaction scope to the Expo repository interface.
export function adapter(sqlite) {
  return {
    execAsync: async sql => sqlite.exec(sql),
    runAsync: async (sql, ...args) => {
      const result = sqlite.prepare(sql).run(...args);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
    },
    getFirstAsync: async (sql, ...args) => sqlite.prepare(sql).get(...args),
    getAllAsync: async sql => sqlite.prepare(sql).all(),
    async withTransactionAsync(run) {
      sqlite.exec('BEGIN EXCLUSIVE');
      try { await run(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
}
