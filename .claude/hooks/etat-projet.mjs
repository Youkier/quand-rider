// Hook SessionStart (Claude Code) : injecte l'ÉTAT du projet (docs/STATE.md) dans le contexte
// au démarrage, à la reprise et après compactage, et signale les commits non journalisés.
// Node sans dépendance ; ne lit que docs/STATE.md et `git log`. Ne bloque jamais la session.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const racine = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const fichier = join(racine, 'docs', 'STATE.md');

try {
  if (!existsSync(fichier)) process.exit(0);
  const etat = readFileSync(fichier, 'utf8');
  const lignes = ['=== ÉTAT DU PROJET (docs/STATE.md) ===', etat.trim(), '=== fin de l\'ÉTAT ==='];

  const maj = etat.match(/MAJ : (\d{4}-\d{2}-\d{2})/)?.[1];
  if (maj) {
    try {
      const sortie = execFileSync('git', ['log', `--since=${maj} 23:59:59`, '--oneline'], {
        cwd: racine, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000,
      });
      const n = sortie.split('\n').filter(Boolean).length;
      if (n > 0) lignes.push(`⚠️ ${n} commit(s) depuis la dernière mise à jour de l'ÉTAT (${maj}) : proposer /journal pour rattraper.`);
    } catch { /* pas de git ou dépôt vide : on ignore */ }
  }

  const attente = join(racine, 'docs', 'journal-a-synchroniser.md');
  if (existsSync(attente) && statSync(attente).size > 0) {
    lignes.push('⚠️ Des entrées de journal attendent d\'être envoyées dans Notion (docs/journal-a-synchroniser.md).');
  }
  lignes.push('Rappel : /reprise pour le résumé de reprise, /journal en fin de séance.');
  process.stdout.write(lignes.join('\n') + '\n');
} catch {
  process.exit(0);
}
