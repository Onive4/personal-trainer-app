// Classificação feita à mão: o que se vê em qualquer academia brasileira (básico),
// o que é conhecido mas pede alguma prática (comum) e variações raras ou de reabilitação (específico).
const fs = require('fs')
const arq = process.argv[2] ?? require('path').join(__dirname, '../../data/exercises.pt.json')
const c = JSON.parse(fs.readFileSync(arq, 'utf8'))

const BASICO = `
Plank Crunches Reverse_Crunch Ab_Crunch_Machine Flat_Bench_Lying_Leg_Raise
Thigh_Abductor Thigh_Adductor
Dumbbell_Alternate_Bicep_Curl Barbell_Curl Dumbbell_Bicep_Curl EZ-Bar_Curl Standing_Biceps_Cable_Curl Hammer_Curls Machine_Bicep_Curl Preacher_Curl
Walking_Treadmill Jogging_Treadmill Running_Treadmill Bicycling_Stationary Recumbent_Bike Elliptical_Trainer Stairmaster Rowing_Stationary Trail_Running_Walking
Wide-Grip_Lat_Pulldown Close-Grip_Front_Lat_Pulldown V-Bar_Pulldown Leverage_Iso_Row
Seated_Cable_Rows T-Bar_Row_with_Handle One-Arm_Dumbbell_Row
Barbell_Hip_Thrust Butt_Lift_Bridge One-Legged_Cable_Kickback
Leverage_Shoulder_Press Dumbbell_Shoulder_Press Seated_Dumbbell_Press Machine_Shoulder_Military_Press
Side_Lateral_Raise Reverse_Machine_Flyes
Standing_Calf_Raises Seated_Calf_Raise Calf_Press_On_The_Leg_Press_Machine
Barbell_Bench_Press_-_Medium_Grip Dumbbell_Bench_Press Incline_Dumbbell_Press Barbell_Incline_Bench_Press_-_Medium_Grip Machine_Bench_Press Leverage_Chest_Press Leverage_Incline_Chest_Press
Butterfly Cable_Crossover Dumbbell_Flyes
Lying_Leg_Curls Seated_Leg_Curl Stiff-Legged_Dumbbell_Deadlift
Leg_Press Leg_Extensions Hack_Squat Smith_Machine_Squat Plie_Dumbbell_Squat
Dumbbell_Lunges Split_Squat_with_Dumbbells
Triceps_Pushdown Triceps_Pushdown_-_Rope_Attachment Machine_Triceps_Extension Standing_Dumbbell_Triceps_Extension EZ-Bar_Skullcrusher
`
const ESPECIFICO = `
Suspended_Fallout Barbell_Ab_Rollout Standing_Cable_Wood_Chop Pallof_Press Pallof_Press_With_Rotation Cable_Russian_Twists Dumbbell_Side_Bend Standing_Cable_Lift
Band_Hip_Adductions
Farmers_Walk Seated_Palm-Up_Barbell_Wrist_Curl Palms-Down_Wrist_Curl_Over_A_Bench Seated_Dumbbell_Palms-Up_Wrist_Curl Seated_Dumbbell_Palms-Down_Wrist_Curl Cable_Wrist_Curl
Zottman_Curl Spider_Curl
Weighted_Pull_Ups Kneeling_High_Pulley_Row Full_Range-Of-Motion_Lat_Pulldown Elevated_Cable_Rows
Reverse_Grip_Bent-Over_Rows Bodyweight_Mid_Row Inverted_Row_with_Straps Incline_Bench_Pull
Hip_Extension_with_Bands Pull_Through Step-up_with_Knee_Raise
Rack_Pulls
Cable_Shoulder_Press Dumbbell_One-Arm_Shoulder_Press Seated_Cable_Shoulder_Press
Band_Pull_Apart Dumbbell_Scaption Lateral_Raise_-_With_Bands Bent_Over_Low-Pulley_Side_Lateral External_Rotation_with_Band External_Rotation_with_Cable Cable_Rope_Rear-Delt_Rows Face_Pull
Dumbbell_Seated_One-Leg_Calf_Raise Barbell_Seated_Calf_Raise
Push-Ups_With_Feet_Elevated Cable_Chest_Press Standing_Cable_Chest_Press One_Arm_Dumbbell_Bench_Press
Good_Morning Reverse_Hyperextension Glute_Ham_Raise Natural_Glute_Ham_Raise
Chair_Squat Front_Squat_Clean_Grip Barbell_Hack_Squat Box_Squat Trap_Bar_Deadlift Cable_Hip_Adduction
Barbell_Side_Split_Squat
Cable_Shrugs
Close-Grip_Dumbbell_Press Smith_Machine_Close-Grip_Bench_Press Cable_One_Arm_Tricep_Extension
`
const lista = (s) => s.split(/\s+/).filter(Boolean)
const basico = new Set(lista(BASICO))
const especifico = new Set(lista(ESPECIFICO))
for (const s of [...basico, ...especifico]) if (!c.some((e) => e.slug === s)) throw new Error('slug inexistente: ' + s)
for (const s of basico) if (especifico.has(s)) throw new Error('nas duas listas: ' + s)

const conta = { basico: 0, comum: 0, especifico: 0 }
const saida = c.map((e) => {
  const familiaridade = basico.has(e.slug) ? 'basico' : especifico.has(e.slug) ? 'especifico' : 'comum'
  conta[familiaridade]++
  // Adução trabalha a parte interna da coxa, não o quadríceps.
  const musculo_primario = e.slug === 'Cable_Hip_Adduction' ? 'adutores' : e.musculo_primario
  // Panturrilha só estabiliza em agachamento, leg press e elevação de quadril: não conta como volume.
  const musculos_secundarios = musculo_primario === 'panturrilha' ? e.musculos_secundarios : e.musculos_secundarios.filter((m) => m !== 'panturrilha')
  const { contraindicacoes, ...resto } = e
  return { ...resto, musculo_primario, musculos_secundarios, familiaridade, contraindicacoes }
})
fs.writeFileSync(arq, JSON.stringify(saida, null, 1) + '\n')
console.log(conta)
