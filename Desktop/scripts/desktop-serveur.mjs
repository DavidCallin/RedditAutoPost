// Lance le serveur de la version Web pour l'app Desktop, et l'arrête si l'app se ferme,
// même brutalement : son entrée standard (reliée à l'app) se ferme alors.
process.stdin.on('end', () => process.exit(0));
process.stdin.on('error', () => process.exit(0));
process.stdin.resume();

await import('./server.js');
