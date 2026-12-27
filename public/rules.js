export const handleOK=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{3,24}$/.test(s)&&/[A-Za-z0-9]/.test(s)
export const nameOK=s=>typeof s==='string'&&s.trim().length>0&&Array.from(s.trim()).length<=40&&!/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(s)
export const passChecks=[
 ['8+ characters',s=>[...s].length>=8],
 ['Uppercase',s=>/\p{Lu}/u.test(s)],
 ['Lowercase',s=>/\p{Ll}/u.test(s)],
 ['Number',s=>/[0-9]/.test(s)],
 ['Symbol',s=>/[\p{P}\p{S}]/u.test(s)]
]
export const passOK=s=>typeof s==='string'&&s.length<=128&&passChecks.every(([,test])=>test(s))

export const emailOK=s=>typeof s==='string'&&s.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s)
