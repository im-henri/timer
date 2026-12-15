// node tools/build-portable.mjs [output.html]
// Put the site, including both offline voices, into a single tablet-friendly file.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(resolve(root, file), 'utf8');
const data = (file, type) => 'data:' + type + ';base64,' + readFileSync(resolve(root, file)).toString('base64');
const files = dir => readdirSync(resolve(root, dir)).map(file => dir + file);
const sounds = {};
for (const dir of ['', 'speech/heart/', 'speech/michael/']) {
  for (const file of files(dir).filter(name => name.endsWith('.mp3'))) {
    sounds[file.slice(0, -4)] = data(file, 'audio/mpeg');
  }
}
const licenses = files('fonts/').filter(file => file.endsWith('LICENSE.txt')).map(read).join('\n');
const script = read('script.js')
  .replaceAll(/'\.\/(movement|workout)\.js'/g, (_, name) => "'" + data(name + '.js', 'text/javascript') + "'")
  .replace("fetch(file + '.mp3')", 'fetch(embeddedSounds[file])')
  .replace("fetch('Workouts/jokkeri_ventti.json')",
    "fetch('" + data('Workouts/jokkeri_ventti.json', 'application/json') + "')");
const html = read('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>\n' + read('style.css') + '\n</style>')
  .replaceAll('mark.svg', data('mark.svg', 'image/svg+xml'))
  .replaceAll(/fonts\/[\w-]+\.woff2/g, file => data(file, 'font/woff2'))
  .replace('<script type="module" src="script.js"></script>', () =>
    '<script type="text/plain" id="font-licenses">\n' + licenses + '\n</script>\n' +
    '<script type="module">\nconst embeddedSounds=' + JSON.stringify(sounds) + ';\n' + script + '\n</script>');
writeFileSync(process.argv[2] ?? 'Jokkeri-Ventti.html', html);
