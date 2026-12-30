# Gera a parte de conteúdo da migração 003 (rode: python3 scripts/catalogo.py). Conteúdo original do projeto.
import json, re
from pathlib import Path
def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    if isinstance(v, list): return "array[%s]::text[]" % ','.join(q(x) for x in v)
    if isinstance(v, dict): v = json.dumps(v, ensure_ascii=False)
    return "'" + v.replace("'", "''") + "'"
out = []
def ins(tabela, colunas, linhas):
    out.append(f"insert into public.{tabela} ({colunas}) values\n" + ',\n'.join('  (' + ', '.join(q(v) for v in l) + ')' for l in linhas) + ';')

ins('pericias', 'id,nome,grupo,atributo', [
 ('atletismo','Atletismo','Físicas','forca'),('acrobacia','Acrobacia','Físicas','destreza'),('furtividade','Furtividade','Físicas','destreza'),
 ('espadas','Espadas','Combate','forca'),('armas_fogo','Armas de fogo','Combate','destreza'),('artes_marciais','Artes marciais','Combate','forca'),
 ('medicina','Medicina','Conhecimento','inteligencia'),('engenharia','Engenharia','Conhecimento','inteligencia'),('historia','História','Conhecimento','inteligencia'),
 ('navegacao','Navegação','Exploração','sabedoria'),('sobrevivencia','Sobrevivência','Exploração','sabedoria'),('investigacao','Investigação','Exploração','inteligencia'),
 ('persuasao','Persuasão','Sociais','carisma'),('intimidacao','Intimidação','Sociais','carisma'),('enganacao','Enganação','Sociais','carisma'),
 ('observacao','Observação','Percepção','sabedoria'),('intuicao','Intuição','Percepção','sabedoria'),('rastreio','Rastreio','Percepção','sabedoria')])

P = lambda **k: {'tipo': 'passivo', **k}
AT = lambda **k: {'tipo': 'ataque', **k}
CU = lambda valor, **k: {'tipo': 'cura', 'valor': valor, **k}
EF = lambda alvo, turnos=2, **k: {'tipo': 'efeito', 'alvo': alvo, 'turnos': turnos, **k}
NA = {'tipo': 'narrativo'}

# classe: id, nome, descrição, atributos, pv, vigor, perícias, vantagens, limitações, habilidades(1,3,6,7,10), especializações
classes = [
 ('espadachim','Espadachim','Mestre de lâminas.',['forca','destreza'],14,5,['espadas','atletismo','intimidacao'],'Boa vida e dano constante.','Poucas opções à distância e de suporte.',
  [('Postura de Lâmina','+1 de dano.',0,P(dano=1)),('Corte Cruzado','Ataque preciso.',2,AT(acerto=1,bonus_dano=1)),('Aparar','Reduz o dano sofrido.',1,EF('si',2,reducao=2)),('Corte Voador','Ataque que rasga a defesa.',3,AT(dano=7,ignora_def=1)),('Corte Supremo','Golpe máximo.',5,AT(dano=7,bonus_dano=4,condicao='sangramento'))],
  [('Duelista','+1 de ataque.',P(acerto=1)),('Estilo Múltiplas Lâminas','+1 de dano.',P(dano=1))]),
 ('combatente','Combatente','Luta corpo a corpo e aguenta a linha de frente.',['forca','destreza'],16,5,['artes_marciais','atletismo','sobrevivencia'],'A maior vida do jogo.','Pouco Vigor e pouca utilidade fora do combate.',
  [('Casca Grossa','+2 de vida máxima.',0,P(pv=2)),('Sequência de Golpes','Golpes encadeados.',2,AT(bonus_dano=2)),('Agarrão','Imobiliza o alvo.',2,AT(condicao='imobilizacao')),('Impacto Demolidor','Pode atordoar.',4,AT(dano=7,condicao='atordoamento')),('Fúria dos Punhos','Golpe máximo.',5,AT(dano=7,bonus_dano=5))],
  [('Muralha','Reduz 1 de todo dano físico.',P(reducao=1)),('Pugilista','+1 de dano.',P(dano=1))]),
 ('atirador','Atirador','Precisão à distância.',['destreza'],12,6,['armas_fogo','observacao','furtividade'],'Ataca de longe com alta precisão.','Vida baixa; arma de fogo soma só metade do atributo.',
  [('Mira Firme','+1 de dano.',0,P(dano=1)),('Tiro Certeiro','Muito difícil de errar.',2,AT(acerto=2)),('Tiro Incapacitante','Imobiliza.',2,AT(condicao='imobilizacao')),('Tiro Perfurante','Ignora parte da defesa.',3,AT(dano=7,ignora_def=2)),('Bala do Destino','Golpe máximo.',5,AT(dano=7,bonus_dano=4,acerto=2))],
  [('Franco-atirador','+1 de ataque.',P(acerto=1)),('Pistoleiro','+2 de iniciativa.',P(iniciativa=2))]),
 ('navegador','Navegador','Lê mares, ventos e inimigos.',['sabedoria'],12,7,['navegacao','observacao','intuicao'],'Essencial na exploração e controla o campo.','Dano baixo.',
  [('Senso do Tempo','+1 de iniciativa.',0,P(iniciativa=1)),('Ordem Tática','Um aliado ganha +2 de ataque.',2,EF('aliado',2,acerto=2)),('Aproveitar o Vento','Um aliado ganha +2 de DEF.',2,EF('aliado',2,defesa_=0,**{'def':2})),('Rajada','Derruba e atordoa.',4,EF('inimigo',1,condicao='atordoamento',resiste='constituicao',atributo='sabedoria')),('Olho da Tormenta','Grande bônus para um aliado.',5,EF('aliado',3,acerto=2,dano=3))],
  [('Cartógrafo','+1 de DEF.',P(**{'def':1})),('Meteorologista','+2 de Vigor.',P(vigor=2))]),
 ('medico','Médico','Mantém o bando de pé.',['inteligencia'],12,7,['medicina','intuicao','artes_marciais'],'A melhor cura do jogo.','Dano baixo.',
  [('Primeiros Socorros','Cura um aliado.',2,CU(6)),('Antídoto','Cura e remove envenenamento.',2,CU(5,remove='envenenamento')),('Estancar','Cura e remove sangramento.',2,CU(6,remove='sangramento')),('Cirurgia de Campo','Cura forte.',4,CU(12)),('Milagre','Cura máxima.',5,CU(18))],
  [('Cirurgião','+2 em toda cura.',P(cura=2)),('Farmacêutico','+2 de Vigor.',P(vigor=2))]),
 ('engenheiro','Engenheiro','Inventa e conserta.',['inteligencia'],13,7,['engenharia','investigacao','armas_fogo'],'Versátil: dano, defesa e controle.','Depende de Vigor.',
  [('Engenhoca','Disparo improvisado.',1,AT(atributo='inteligencia',dano=5)),('Barreira Portátil','Um aliado reduz dano.',2,EF('aliado',2,reducao=2)),('Rede Lançadora','Imobiliza.',2,AT(atributo='inteligencia',condicao='imobilizacao')),('Carga Explosiva','Queima o alvo.',4,AT(atributo='inteligencia',dano=7,condicao='queimadura')),('Máquina de Guerra','Golpe máximo.',5,AT(atributo='inteligencia',dano=7,bonus_dano=5))],
  [('Armeiro','+1 de dano.',P(dano=1)),('Blindador','+1 de DEF.',P(**{'def':1}))]),
 ('cozinheiro','Cozinheiro','Alimenta e luta.',['forca','constituicao','destreza'],14,6,['artes_marciais','sobrevivencia','persuasao'],'Híbrido de dano e cura.','Não é o melhor em nenhum dos dois.',
  [('Lanche de Combate','Recupera um aliado.',2,CU(4,atributo='sabedoria')),('Chute Flamejante','Queima o alvo.',3,AT(condicao='queimadura')),('Refeição Reforçada','Aliado ganha +2 de dano.',2,EF('aliado',3,dano=2)),('Corte de Chef','Ataque avançado.',3,AT(dano=7,acerto=1)),('Banquete de Guerra','Cura grande.',5,CU(14,atributo='sabedoria'))],
  [('Pernas de Aço','+1 de dano.',P(dano=1)),('Nutricionista','+2 em toda cura.',P(cura=2))]),
 ('musico','Músico','Inspira aliados e perturba inimigos.',['carisma'],11,8,['persuasao','acrobacia','enganacao'],'Muito Vigor e melhor suporte de grupo.','A menor vida do jogo.',
  [('Canção de Coragem','Aliado ganha +2 de ataque.',2,EF('aliado',3,acerto=2)),('Nota Dissonante','Inimigo sofre -2 de ataque.',2,EF('inimigo',2,acerto=-2,resiste='sabedoria')),('Balada Revigorante','Cura pela música.',3,CU(6,atributo='carisma')),('Acalanto','Faz o alvo dormir 1 turno.',4,EF('inimigo',1,condicao='atordoamento',resiste='sabedoria')),('Sinfonia do Mar','Aliado muito fortalecido.',5,EF('aliado',3,acerto=2,dano=3,reducao=2))],
  [('Maestro','+2 de Vigor.',P(vigor=2)),('Artista Acrobata','+1 de DEF.',P(**{'def':1}))]),
]
classes[3][9][2] = ('Aproveitar o Vento','Um aliado ganha +2 de DEF.',2,EF('aliado',2,**{'def':2}))
ins('classes','id,nome,descricao,atributos,pv,vigor,pericias,vantagens,limitacoes', [c[:9] for c in classes])

habs = []
for c in classes:
    for nivel,(n,d,v,e) in zip((1,3,6,7,10), c[9]): habs.append((f'{c[0]}_{nivel}','classe',c[0],nivel,n,d,v,e))
    for i,(n,d,e) in enumerate(c[10],1): habs.append((f'{c[0]}_esp{i}','especializacao',c[0],5,n,d,0,e))

TODOS = ['forca','destreza','constituicao','inteligencia','sabedoria','carisma']
racas = [
 ('humano','Humano','Adaptável e determinado.',TODOS,'',('Determinação','+1 de Vigor máximo.',0,P(vigor=1))),
 ('homem_peixe','Homem-peixe','Força e domínio da água.',['forca','constituicao'],'Precisa de água regularmente.',('Filho do Mar','Respira sob a água e nada com rapidez (se não tiver fruta). +1 de vida.',0,P(pv=1))),
 ('sereiano','Sereiano','O nadador mais veloz.',['destreza','carisma'],'Locomoção em terra limitada antes dos 30 anos.',('Nado Veloz','Respira sob a água; +1 de iniciativa.',0,P(iniciativa=1))),
 ('mink','Mink','Guerreiros com eletricidade natural.',['destreza','sabedoria'],'Lua cheia afeta o comportamento (narrativo).',('Electro','Ataque elétrico que pode atordoar.',3,AT(condicao='atordoamento'))),
 ('gigante','Gigante','Imenso e resistente.',['forca','constituicao'],'-1 de DEF e dificuldade em espaços pequenos.',('Porte Colossal','+4 de vida e -1 de DEF.',0,P(pv=4,**{'def':-1}))),
 ('skypeano','Skypeano','Povo das ilhas do céu.',['sabedoria','inteligencia'],'Pouca experiência com o mar azul.',('Sexto Sentido','+1 de iniciativa.',0,P(iniciativa=1))),
 ('tontatta','Tontatta','Pequeno, rápido e muito forte.',['destreza','forca'],'Muito confiante; dificuldade com objetos grandes. -2 de vida.',('Pequeno Alvo','+1 de DEF e -2 de vida.',0,P(pv=-2,**{'def':1}))),
 ('cyborg','Cyborg','Corpo com peças mecânicas.',['constituicao','inteligencia'],'Precisa de manutenção; -1 de iniciativa.',('Chassi Reforçado','+3 de vida e -1 de iniciativa.',0,P(pv=3,iniciativa=-1))),
]
ins('racas','id,nome,descricao,atributos,limitacoes', [r[:5] for r in racas])
for r in racas:
    n,d,v,e = r[5]; habs.append((f'raca_{r[0]}','raca',r[0],1,n,d,v,e))

frutas = [
 ('gomu','Gomu Gomu no Mi','paramecia','Corpo elástico.','Não nada. Vulnerável a cortes.','Autorização do mestre.',
  [('Corpo de Borracha','Reduz 1 de dano físico.',0,P(reducao=1)),('Soco Esticado','Alcance e força.',2,AT(dano=5,acerto=1)),('Marcha Acelerada','Mais ataque e dano por 3 turnos.',3,EF('si',3,acerto=1,dano=2)),('Punho Gigante','Golpe enorme.',4,AT(dano=7,bonus_dano=2)),('Forma Suprema','Grande bônus por 3 turnos.',6,EF('si',3,acerto=2,dano=3))]),
 ('mera','Mera Mera no Mi','logia','Corpo de fogo.','Não nada. Haki, água do mar e Kairouseki anulam a defesa de Logia.','Autorização do mestre.',
  [('Corpo Ígneo','Reduz 1 de dano físico. Haki atravessa.',0,P(reducao=1)),('Punho de Fogo','Queima o alvo.',3,AT(dano=5,condicao='queimadura')),('Muralha de Chamas','+2 de DEF.',3,EF('si',2,**{'def':2})),('Lança Flamejante','Atravessa defesas.',4,AT(dano=7,ignora_def=2)),('Sol Ardente','Golpe máximo.',6,AT(dano=7,bonus_dano=5,condicao='queimadura'))]),
 ('ushi','Ushi Ushi no Mi: Bisão','zoan','Transforma-se em bisão.','Não nada.','Autorização do mestre.',
  [('Vigor Bestial','+3 de vida máxima.',0,P(pv=3)),('Forma Híbrida','+2 de dano por 3 turnos.',2,EF('si',3,dano=2)),('Couro Espesso','Reduz dano por 3 turnos.',3,EF('si',3,reducao=2)),('Investida','Pode atordoar.',4,AT(dano=7,condicao='atordoamento')),('Fera Desperta','Grande bônus.',6,EF('si',3,dano=3,reducao=2,acerto=1))]),
 ('bara','Bara Bara no Mi','paramecia','O corpo se separa em partes.','Não nada. Os pés precisam ficar no chão.','Autorização do mestre.',
  [('Corpo Separável','+1 de DEF.',0,P(**{'def':1})),('Mão Voadora','Ataque de surpresa.',2,AT(dano=5,acerto=2)),('Dispersar','Muito difícil de acertar.',3,EF('si',1,**{'def':4})),('Tornado de Partes','Causa sangramento.',4,AT(dano=7,condicao='sangramento')),('Festival de Lâminas','Golpe máximo.',6,AT(dano=7,bonus_dano=4,acerto=2))]),
]
ins('frutas','id,nome,categoria,descricao,limitacoes,requisitos', [f[:6] for f in frutas])
for f in frutas:
    for nivel,(n,d,v,e) in zip((1,3,5,7,10), f[6]): habs.append((f'{f[0]}_{nivel}','fruta',f[0],nivel,n,d,v,e))

ins('haki_tipos','id,nome,descricao,nivel_minimo', [
 ('observacao','Haki da Observação','Percepção e antecipação.',3),('armamento','Haki do Armamento','Reforço ofensivo e defensivo.',3),('rei','Haki do Rei','Pressão sobre a vontade alheia. Só com autorização da campanha.',5)])
for hk, lista in {
 'observacao':[('Antecipar','+2 de DEF por 2 turnos.',2,EF('si',2,**{'def':2})),('Ler Intenções','+2 de ataque por 2 turnos.',2,EF('si',2,acerto=2)),('Visão do Instante','+3 de DEF e +1 de ataque.',4,EF('si',2,acerto=1,**{'def':3}))],
 'armamento':[('Revestimento','+2 de dano por 3 turnos; atravessa Logia.',2,EF('si',3,dano=2,haki=1)),('Couraça','Reduz 2 de dano por 3 turnos.',2,EF('si',3,reducao=2)),('Emissão','Golpe que ignora parte da defesa.',4,AT(dano=7,haki=1,ignora_def=2,bonus_dano=2))],
 'rei':[('Intimidar Vontade','Atordoa quem falhar.',4,EF('inimigo',1,condicao='atordoamento',resiste='sabedoria')),('Aura Opressora','Inimigo sofre -2 de ataque.',3,EF('inimigo',3,acerto=-2,resiste='sabedoria')),('Golpe do Soberano','Golpe máximo.',6,AT(dano=7,haki=1,bonus_dano=5))],
}.items():
    for nivel,(n,d,v,e) in enumerate(lista,1): habs.append((f'haki_{hk}_{nivel}','haki',hk,nivel,n,d,v,e))
habs += [('tecnica_1','tecnica','',3,'Técnica Especial','Base 5 (3 com arma leve).',2,AT(dano=5)),
         ('tecnica_2','tecnica','',7,'Técnica Avançada','Base 7 (5 com arma leve).',4,AT(dano=7))]
ins('habilidades','id,origem,dono,nivel,nome,descricao,vigor,efeito', habs)

ins('condicoes','id,nome,descricao,duracao,efeito', [
 ('sangramento','Sangramento','2 de dano no início do turno.',3,{'dano_turno':2}),
 ('envenenamento','Envenenamento','2 de dano por turno e -1 nas rolagens.',3,{'dano_turno':2,'acerto':-1}),
 ('queimadura','Queimadura','3 de dano no início do turno.',2,{'dano_turno':3}),
 ('atordoamento','Atordoamento','Perde o turno.',1,{'sem_acao':1}),
 ('imobilizacao','Imobilização','-2 de DEF; não pode esquivar.',2,{'def':-2}),
 ('cansaco','Cansaço','-2 nas rolagens até descansar.',None,{'acerto':-2}),
 ('inconsciencia','Inconsciência','Não age; -4 de DEF até ser curado.',None,{'sem_acao':1,'def':-4}),
 ('submerso','Submerso (água)','Usuário de fruta afunda: não age.',None,{'sem_acao':1,'def':-4}),
 ('kairouseki','Kairouseki','Anula passivas e poderes de Akuma no Mi.',None,{'acerto':-2})])

def E(i,n,cat,esp,dano=0,atr='forca',per=None,fogo=False,bonus={},req={},rar='comum',ef='',lim=''):
    return (i,n,cat,rar,esp,dano,atr,per,fogo,bonus,req,ef,lim)
ins('equipamentos','id,nome,categoria,raridade,espaco,dano,atributo,pericia,fogo,bonus,requisitos,efeitos,limitacoes', [
 E('desarmado','Golpe desarmado','Armas leves','arma',3,'forca','artes_marciais'),
 E('adaga','Adaga','Armas leves','arma',3,'destreza','espadas'),
 E('katana','Katana','Espadas','arma',5,'forca','espadas'),
 E('florete','Florete','Espadas','arma',3,'destreza','espadas',bonus={'acerto':1}),
 E('montante','Montante','Armas pesadas','arma',7,'forca','espadas',req={'forca':13}),
 E('manopla','Manopla','Armas leves','arma',5,'forca','artes_marciais'),
 E('pistola','Pistola','Armas de fogo','arma',3,'destreza','armas_fogo',True),
 E('rifle','Rifle','Armas de fogo','arma',5,'destreza','armas_fogo',True),
 E('canhao','Canhão de mão','Armas pesadas','arma',7,'destreza','armas_fogo',True,req={'forca':13}),
 E('lamina_lendaria','Lâmina Lendária','Espadas','arma',5,'forca','espadas',bonus={'dano':1},req={'nivel':5},rar='lendario',ef='+1 de dano. Não melhora o acerto.'),
 E('colete','Colete leve','Armaduras','armadura',bonus={'def':1}),
 E('couraca','Couraça média','Armaduras','armadura',bonus={'def':2},req={'forca':12}),
 E('armadura_pesada','Armadura pesada','Armaduras','armadura',bonus={'def':3,'iniciativa':-2},req={'forca':14},lim='-2 de iniciativa.'),
 E('anel_vigor','Anel do Fôlego','Anéis','anel',bonus={'vigor':2},rar='raro'),
 E('anel_vida','Anel da Maré','Anéis','anel',bonus={'pv':3},rar='incomum'),
 E('colar_reflexo','Colar de Concha','Colares','colar',bonus={'iniciativa':1}),
 E('bandana','Bandana da Sorte','Acessórios','acessorio',bonus={'pv':2}),
 E('carne','Carne assada','Equipamentos especiais','consumivel',bonus={'cura':6}),
 E('bandagem','Bandagem','Equipamentos especiais','consumivel',bonus={'cura':2,'remove':'sangramento'}),
 E('antidoto','Antídoto','Equipamentos especiais','consumivel',bonus={'remove':'envenenamento'}),
])
p = Path(__file__).resolve().parent.parent / 'supabase/migrations/003_sistema_d10.sql'
base = p.read_text().split('\n-- >>> CONTEÚDO')[0].removesuffix('\ncommit;\n').rstrip()
p.write_text(base + '\n\n-- >>> CONTEÚDO (gerado por scripts/catalogo.py)\n' + '\n\n'.join(out) + '\n\ncommit;\n')
print(len(habs), 'habilidades')
