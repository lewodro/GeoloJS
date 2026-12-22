// The launch film as data. 120 beats per minute at 60 frames a second, so
// one beat is 30 frames. The picture and the sound read the same list.
export const fps=60,beat=30
const list=[
  // Cold open: everything the library can do to a stone.
  ['erupt',4],['crack',2],['wear',2],['split',3],['seeds',3],
  // Back to the oldest rock, then forward to today.
  ['rewind',2],['tsingy',4],['elbe',3],['causeway',4],['spires',4],['trovants',3],['creek',5],
  // What that is good for.
  ['walk',4],['tiers',3],['code',6],['pack',10]
]
let at=0
export const shots=list.map(([name,beats])=>{
  const shot={name,beats,start:at,from:at*beat,frames:beats*beat}
  at+=beats
  return shot
})
export const beats=at,frames=at*beat,seconds=frames/fps
export const cue=name=>shots.find(s=>s.name===name).start
