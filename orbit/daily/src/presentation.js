export const productName = 'Orbit';

const orbitMark = '<circle cx="26" cy="21.5" r="17.3"/><path d="M39 9C57 5 53 14 30 25S-4 34 9 22" stroke="#00625F"/><circle cx="14" cy="36" r="2.6" fill="#008480" stroke="none"/>';
export const mark = '<svg class="mark" viewBox="0 0 52 43" width="28" height="23" fill="none" stroke="#008378" stroke-width="3.35" stroke-linecap="round" aria-hidden="true">'+orbitMark+'</svg>';
export const favicon = 'data:image/svg+xml,'+encodeURIComponent(mark.replace('class="mark"', 'xmlns="http://www.w3.org/2000/svg"'));

export const navSections = [['today','오늘'],['daily-cases','사건'],['practice','실전'],['library','원리'],['questions','질문'],['map','내 지도']];
export const activeSection = route => ({daily:'daily-cases',first:'practice',cases:'practice',case:'practice',review:'practice', principle:'library', indexed:'questions'})[route] ?? route;
export const labUrl = protocol => protocol === 'file:' ? './Harbor.html#collision' : 'http://127.0.0.1:55493/orbit/lab#collision';

const tracks = {
  concert: 'M8 10H27Q34 10 39 18T51 26H91M8 42H27Q34 42 39 34T51 26M17 6v8m6-8v8m-6 24v8m6-8v8',
  database: 'M8 12H39Q47 12 52 19L58 27H70V8H89M8 39H39Q47 39 52 32L58 27H70V44H89M70 27H89M78 4v8m0 11v8m0 9v8',
  cache: 'M8 10H22L39 25H64L80 11H91M8 25H39M8 41H22L39 25M64 25L80 41H91M52 20v10',
  handoff: 'M8 26H27Q35 26 42 16L50 9H91M27 26Q35 26 42 36L50 43H91M55 5v8m6-8v8M55 39v8m6-8v8',
  payment: 'M9 26H90M25 26V12Q25 7 31 7H76Q82 7 82 12V26M41 21v10m6-10v10m6-10v10m6-10v10',
};
const switches = {
  concert: [[8,10],[8,42],[51,26],[91,26]],
  database: [[8,12],[8,39],[58,27],[89,8],[89,27],[89,44]],
  cache: [[8,10],[8,25],[8,41],[39,25],[64,25],[91,11],[91,41]],
  handoff: [[8,26],[27,26],[91,9],[91,43]],
  payment: [[9,26],[25,26],[82,26],[90,26]],
};
export function incidentDiagram(id) {
  return '<svg class="incident-diagram" viewBox="0 0 100 52" aria-hidden="true"><path d="'+tracks[id]+'"/>'
    +switches[id].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="2.8"/>').join('')+'</svg>';
}
