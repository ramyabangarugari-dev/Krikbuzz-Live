export const questions=[
 'Which batter has the most runs?',
 'Who is the leading run getter?',
 'How many runs did Jones score?',
 'What is the current score?',
 'Who will win tomorrow?'
]
export const prompt=q=>'Classify the requested answer type. TOP means identify the highest scoring batter by comparing batters. SCORE means report a number for a specific player or team. UNKNOWN means predict the future or anything else. A comparison asking who leads is TOP even if the word runs appears. Return one label only. Question: '+q
export function route(q){
 const s=q.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
 if(/\b(will|tomorrow|predict|next|future|could|would|if|not|never|against|bowler|conceded|over|overs|partnership|team|teams|wickets|sixes|fours)\b/.test(s))return 'UNKNOWN'
 if(/^(who|which (batter|batsman|player)) (has |has scored |scored |made |has made |got |is |was )?(the )?(most runs|highest score|leading run getter|top scorer|highest run scorer|leading scorer)( so far)?$/.test(s))return 'TOP'
 if(/^(what is (the )?(current |live )?score|how many runs did [a-z]+ (score|make)|current score)$/.test(s))return 'SCORE'
 return 'UNKNOWN'
}
