// Extracted/adapted from hey8v0/ST-iPhonie @ e38c1b4d79f8b1a33cccd978aa31bc18c3823f17. See NOTICE.
// Fish-only subset of parameters.js: constants, namedEmotion, emotionTag; other engines removed.
const FISH_S1_EMOTIONS=['happy','sad','angry','excited','calm','nervous','confident','surprised','satisfied','delighted','scared','worried','upset','frustrated','depressed','empathetic','embarrassed','disgusted','moved','proud','relaxed','grateful','curious','sarcastic','disdainful','unhappy','anxious','hysterical','indifferent','uncertain','doubtful','confused','disappointed','regretful','guilty','ashamed','jealous','envious','hopeful','optimistic','pessimistic','nostalgic','lonely','bored','contemptuous','sympathetic','compassionate','determined','resigned'];
const FISH_S1_TONES=['in a hurry tone','shouting','screaming','whispering','soft tone'];
const MINI_EMOTION_WORDS={happy:['happy','joyful','excited','cheerful','delighted','开心','高兴','快乐','喜悦','兴奋','愉快','欣喜','得意','雀跃','幸福','激动'],sad:['sad','upset','depressed','sorrowful','crying','难过','伤心','悲伤','沮丧','失落','委屈','哭泣','哽咽','低落','心疼'],angry:['angry','furious','annoyed','mad','生气','愤怒','恼火','不满','暴怒','气愤','不耐烦','烦躁'],fearful:['fearful','scared','afraid','nervous','anxious','害怕','恐惧','紧张','担心','不安','惊恐','慌张','焦虑'],disgusted:['disgusted','contemptuous','disdainful','厌恶','嫌弃','恶心','鄙视','轻蔑','不屑'],surprised:['surprised','shocked','astonished','惊讶','吃惊','震惊','意外','诧异','惊喜'],calm:['calm','gentle','neutral','soft','relaxed','平静','冷静','温柔','淡然','冷淡','平淡','轻声','温和','沉稳','认真','严肃'],fluent:['fluent','流畅','生动'],whisper:['whisper','whispering','whispers','低语','耳语','悄悄','小声']};
function namedEmotion(value){
 const word=String(value||'').trim().toLowerCase(), entries=Object.entries(MINI_EMOTION_WORDS);
 if(!word)return '';
 if(/\b(?:unhappy|unhappiness)\b|(?:不|没|没有|并不)(?:太|很|怎么|那么)?(?:开心|高兴|快乐|愉快)/.test(word))return 'sad';
 const exact=entries.find(([,words])=>words.includes(word));if(exact)return exact[0];
 for(const [id,words] of entries)for(const term of words){
  let at=-1;while((at=word.indexOf(term,at+1))>=0){
   if(/[a-z]/.test(term)&&(/[a-z]/.test(word[at-1]||'')||/[a-z]/.test(word[at+term.length]||'')))continue;
   const before=word.slice(0,at);
   if(/\b(?:not|never|no|without)\s+(?:(?:very|really|so)\s+)*$/.test(before)||/(?:不|没|没有|并非|不是|别)(?:太|很|那么)?$/.test(before))continue;
   return id;
  }
 }
 return '';
}
const ENGLISH={fearful:'scared',whisper:'whispering',fluent:''};
export function fishEmotion(model,emotion,text){
 model=String(model).replace(/^fish-audio\//,'');let word=String(emotion||'').trim();
 if(!word||/^\s*[[(]/.test(text))return text;
 if(model==='drama-3'){word=word.replace(/^\[([^\]]*)\]$/,'$1').replace(/[[\]]/g,'').trim();return word&&word.length<=120?`[${word}] ${text}`:text;}
 if(!/^[a-z]/i.test(word)){const found=namedEmotion(word);word=found?ENGLISH[found]??found:'';if(!word)return text;}
 if(model==='s1'){const w=word.toLowerCase();return FISH_S1_EMOTIONS.includes(w)||FISH_S1_TONES.includes(w)?`(${w}) ${text}`:text;}
 return /^[a-z][a-z ,'-]{1,40}$/i.test(word)?`[${word.toLowerCase()}] ${text}`:text;
}
