// pm2 config · start:  pm2 start ecosystem.config.cjs   · reload after deploy:  pm2 reload bcq-api
module.exports = {
  apps: [
    {
      name: 'bcq-api',
      script: './dist/server.js',
      cwd: __dirname,
      // One process only: duel rooms, the match queue and cron jobs live in memory.
      exec_mode: 'fork',
      instances: 1,
      node_args: '--enable-source-maps',
      // .env is read by src/config.ts (dotenv) from this folder, so restart/reload picks up changes
      max_memory_restart: '600M',
      time: true,
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      merge_logs: true, // keep the file names above as written (no -0 suffix)
      kill_timeout: 10000, // let open socket connections close
    },
  ],
};
