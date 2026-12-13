#!/usr/bin/env python3
"""
Converte as abas "Aulas — Português / Matemática / Raciocínio Lógico / Informática" do plano original
(Cronograma_reinício.xlsx) na aba "Aulas" do template do importador (Data | Disciplina | Tópico | O que assistir/fazer).

Uso:
  python3 scripts/converter_aulas.py --plano Cronograma_reinício.xlsx --template Cronograma_Una_Vox_5.xlsx \
      --saida Cronograma_Una_Vox_6.xlsx --deslocamento-dias 7

- As datas do plano original vêm como "dd/mm" (sem ano): de 01/01 em diante = ano seguinte ao do início.
- --deslocamento-dias alinha as aulas com as datas da aba Temas (padrão 7: o plano passa a começar em 14/12/2026).
- Linhas com dois tópicos ("A + B" e descrição "A: texto; B: texto") viram uma linha por tópico.
- A semana 1 do plano original era parcial (quarta a sexta): por padrão ela é encaixada nos primeiros dias de cada
  disciplina a partir de --inicio-plano (2026-12-14), para as aulas começarem já na segunda.
- Só acrescenta/substitui a aba "Aulas"; as outras abas não são alteradas.
"""
import argparse, copy, re, sys, unicodedata
from datetime import date, timedelta
from openpyxl import load_workbook
from openpyxl.styles import Alignment
from openpyxl.utils import get_column_letter

ABAS = {
    'Aulas — Português': 'Português',
    'Aulas — Matemática': 'Matemática',
    'Aulas — Raciocínio Lógico': 'Raciocínio lógico',
    'Aulas — Informática': 'Informática',
}

def chave(t):
    t = unicodedata.normalize('NFD', str(t or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'\s+', ' ', t).strip()

# Dias da semana (0=segunda) em que cada disciplina tem bloco na Rotina
DIAS_DA_DISCIPLINA = {
    'Português': [0, 1, 2, 3, 4],
    'Matemática': [0, 2, 4],
    'Raciocínio lógico': [1, 3],
    'Informática': [1, 3],
}

def encaixar_semana1(linhas, inicio_plano):
    """A semana 1 do plano original era parcial (quarta a sexta). Aqui ela é encaixada nos PRIMEIROS dias de
    estudo de cada disciplina na semana que começa em `inicio_plano`, na mesma ordem, para as aulas
    começarem já na segunda-feira do início do plano."""
    saida, por_disc = [], {}
    for l in linhas:
        # a semana 1 original (já deslocada) cai antes da segunda semana do plano
        if l[0] < inicio_plano + timedelta(days=7):
            por_disc.setdefault(l[1], []).append(l)
        else:
            saida.append(l)
    for disc, itens in por_disc.items():
        dias = [inicio_plano + timedelta(days=d) for d in DIAS_DA_DISCIPLINA[disc]]
        datas_orig = sorted({i[0] for i in itens})
        for i, (d, dsc, top, desc) in enumerate(itens):
            alvo = dias[min(datas_orig.index(d), len(dias) - 1)]
            saida.append((alvo, dsc, top, desc))
    return sorted(saida, key=lambda x: (x[0], x[1]))

def ler_aulas(wb, ano_inicio, desloc):
    linhas, avisos = [], []
    for aba, disc in ABAS.items():
        if aba not in wb.sheetnames:
            avisos.append(f'Aba "{aba}" não encontrada — ignorada.')
            continue
        ws = wb[aba]
        for i, row in enumerate(ws.iter_rows(min_row=1, values_only=True), start=1):
            sem, data, _dia, topico, desc = (list(row) + [None] * 5)[:5]
            if not data or not re.match(r'^\d{1,2}/\d{1,2}$', str(data).strip()):
                continue
            dd, mm = map(int, str(data).strip().split('/'))
            ano = ano_inicio if mm >= 7 else ano_inicio + 1   # plano de dez/2026 a mar/2027
            d = date(ano, mm, dd) + timedelta(days=desloc)
            topico = str(topico or '').strip()
            desc = str(desc or '').strip()
            if ' + ' in topico:
                nomes = [t.strip() for t in topico.split(' + ')]
                # descrição no formato "Tópico A: texto; Tópico B: texto"
                partes = {}
                for seg in [s.strip() for s in re.split(r';\s*', desc) if s.strip()]:
                    if ':' in seg:
                        n, t = seg.split(':', 1)
                        partes[chave(n)] = t.strip()
                if all(chave(n) in partes for n in nomes):
                    for n in nomes:
                        linhas.append((d, disc, n, partes[chave(n)]))
                    continue
                avisos.append(f'{aba} linha {i}: "{topico}" tem vários tópicos mas a descrição não separa por tópico — mantida numa linha só.')
            linhas.append((d, disc, topico, desc))
    linhas.sort(key=lambda x: (x[0], x[1]))
    return linhas, avisos

def montar_aba(wb, linhas):
    if 'Aulas' in wb.sheetnames:
        del wb['Aulas']
    ref = wb['Temas']
    ws = wb.create_sheet('Aulas')
    ws['A1'] = ('Opcional. Diga o que assistir/fazer em cada DIA. Uma linha por disciplina e por tópico. '
                'Disciplina e Tópico escritos igual à aba Temas. Data no formato AAAA-MM-DD.')
    ws.merge_cells('A1:D1')
    for col, titulo in enumerate(['Data (YYYY-MM-DD)', 'Disciplina', 'Tópico', 'O que assistir/fazer'], start=1):
        ws.cell(row=2, column=col, value=titulo)
    for col in range(1, 5):
        for r in (1, 2):
            src = ref.cell(row=r, column=min(col, 5))
            dst = ws.cell(row=r, column=col)
            dst.font = copy.copy(src.font); dst.fill = copy.copy(src.fill)
            dst.alignment = copy.copy(src.alignment); dst.border = copy.copy(src.border)
    ws.row_dimensions[1].height = ref.row_dimensions[1].height or 32
    ws.row_dimensions[2].height = ref.row_dimensions[2].height or 22
    for col, w in zip('ABCD', (20, 22, 34, 60)):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = 'A3'
    for n, (d, disc, topico, desc) in enumerate(linhas, start=3):
        ws.cell(row=n, column=1, value=d.isoformat())
        ws.cell(row=n, column=2, value=disc)
        ws.cell(row=n, column=3, value=topico)
        c = ws.cell(row=n, column=4, value=desc)
        c.alignment = Alignment(wrap_text=True, vertical='top')
    return ws

def _achar(ws, texto):
    for row in ws.iter_rows():
        for c in row:
            if c.value and str(c.value).startswith(texto):
                return c.row
    return None

def _copiar_estilo(ws, de, para):
    for col in range(1, 5):
        a, b = ws.cell(row=de, column=col), ws.cell(row=para, column=col)
        b.font = copy.copy(a.font); b.fill = copy.copy(a.fill); b.border = copy.copy(a.border)
        b.alignment = copy.copy(a.alignment); b.number_format = a.number_format
    ws.row_dimensions[para].height = ws.row_dimensions[de].height

def atualizar_como_usar(wb):
    """Acrescenta a seção "6. Aba Aulas (opcional)" na aba Como usar (se ainda não existir)."""
    ws = wb['Como usar']
    if _achar(ws, '6. Aba Aulas'):
        return
    cab = _achar(ws, '5. Regras importantes')
    ult = ws.max_row
    while not any(ws.cell(row=ult, column=c).value for c in range(1, 5)):
        ult -= 1
    nova = ult + 2
    ws.cell(row=nova, column=2, value='6. Aba Aulas (opcional)')
    _copiar_estilo(ws, cab, nova)
    linhas = [
        ('O que é', 'O que assistir/fazer em cada DIA, por disciplina. Aparece no cartão e no modal da Visão geral ("O que fazer hoje").'),
        ('Colunas', 'Data (AAAA-MM-DD) | Disciplina | Tópico | O que assistir/fazer. Uma linha por disciplina e por tópico no dia.'),
        ('Igual à aba Temas', 'Escreva a Disciplina e o Tópico exatamente como na aba Temas: é assim que o app liga a aula ao tópico da aba Conteúdo.'),
        ('Ao marcar Feita', 'O tópico vai para "Estudando" (revisão de 1 dia). Na última aula do tópico, as 5 revisões (1, 7, 15, 30, 60 dias) são agendadas.'),
    ]
    for i, (a, b) in enumerate(linhas, start=1):
        r = nova + i
        ws.cell(row=r, column=2, value=a); ws.cell(row=r, column=3, value=b)
        _copiar_estilo(ws, ult, r)
        try:
            ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
        except Exception:
            pass
        ws.cell(row=r, column=3).alignment = Alignment(wrap_text=True, vertical='top')
        ws.row_dimensions[r].height = 48

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--plano', required=True)
    ap.add_argument('--template', required=True)
    ap.add_argument('--saida', required=True)
    ap.add_argument('--deslocamento-dias', type=int, default=7)
    ap.add_argument('--ano-inicio', type=int, default=2026)
    ap.add_argument('--inicio-plano', default='2026-12-14',
                    help='Segunda-feira de início do plano. A semana 1 parcial é encaixada a partir dela (use "" para não encaixar).')
    a = ap.parse_args()

    plano = load_workbook(a.plano, data_only=True)
    linhas, avisos = ler_aulas(plano, a.ano_inicio, a.deslocamento_dias)
    if a.inicio_plano:
        y, m, d = map(int, a.inicio_plano.split('-'))
        linhas = encaixar_semana1(linhas, date(y, m, d))

    wb = load_workbook(a.template)
    montar_aba(wb, linhas)
    atualizar_como_usar(wb)
    wb.save(a.saida)

    print(f'{len(linhas)} linhas na aba Aulas ({linhas[0][0]} a {linhas[-1][0]}).')
    for av in avisos:
        print('AVISO:', av)

if __name__ == '__main__':
    sys.exit(main())
