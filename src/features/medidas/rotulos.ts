export type Circ = 'pescoco' | 'cintura' | 'quadril' | 'torax' | 'braco_d' | 'braco_e' | 'coxa_d' | 'coxa_e' | 'panturrilha'

export const CIRCUNFERENCIAS: { campo: Circ; rotulo: string; dica: string }[] = [
  { campo: 'pescoco', rotulo: 'Pescoço', dica: 'logo abaixo do pomo de adão' },
  { campo: 'cintura', rotulo: 'Cintura', dica: 'na altura do umbigo, sem encolher a barriga' },
  { campo: 'quadril', rotulo: 'Quadril', dica: 'na parte mais larga do bumbum' },
  { campo: 'torax', rotulo: 'Tórax', dica: 'na linha dos mamilos' },
  { campo: 'braco_d', rotulo: 'Braço direito', dica: 'meio do braço, relaxado' },
  { campo: 'braco_e', rotulo: 'Braço esquerdo', dica: 'meio do braço, relaxado' },
  { campo: 'coxa_d', rotulo: 'Coxa direita', dica: 'meio da coxa' },
  { campo: 'coxa_e', rotulo: 'Coxa esquerda', dica: 'meio da coxa' },
  { campo: 'panturrilha', rotulo: 'Panturrilha', dica: 'parte mais grossa' },
]
