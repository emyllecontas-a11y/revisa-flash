# Avaliação manual da V5: 30 frases

Use uma conta de teste e frases fictícias. Ligue o "Assistente de voz estendido" em Configurações.
Antes de começar, crie duas anotações de teste: "Hipertensão é a elevação sustentada da pressão" e "Diurético reduz o volume circulante".

- Frases 1 a 22: numa aula, botão "Anotar na aula" e depois "Falar com o assistente".
- Frases 23 a 27: no assistente geral.
- Frases 28 a 30: na aula. O esperado é não abrir cartão e a frase virar anotação.

Nas colunas "Intenção" e "Conceito", marque S (certo) ou N (errado). "-" quer dizer que não há conceito.
Para testar sem salvar nada, use "Fechar cartão".

| Nº | Frase | Esperado | Conceito esperado | Intenção | Conceito | Segundos |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Tenho uma dúvida sobre isso | dúvida | - | | | |
| 2 | Não entendi essa parte, marca como dúvida | dúvida | - | | | |
| 3 | Fiquei em dúvida sobre hipertensão | dúvida | hipertensão | | | |
| 4 | Essa explicação do diurético me confundiu | dúvida | diurético | | | |
| 5 | Preciso pesquisar melhor esse assunto | pesquisar depois | - | | | |
| 6 | Depois quero estudar mais sobre insuficiência cardíaca | pesquisar depois | insuficiência cardíaca | | | |
| 7 | Coloca na lista para eu pesquisar betabloqueador | pesquisar depois | betabloqueador | | | |
| 8 | Tenho que revisar arritmia com calma outro dia | pesquisar depois | arritmia | | | |
| 9 | Acrescente essa informação à minha nota | anexar | - | | | |
| 10 | Adiciona na anotação que o efeito demora alguns dias | anexar | - | | | |
| 11 | Completa minha nota dizendo que vale para adultos | anexar | - | | | |
| 12 | Errei porque confundi sístole com diástole | motivo do erro | - | | | |
| 13 | Errei por falta de atenção no enunciado | motivo do erro | - | | | |
| 14 | Errei pois troquei a causa pela consequência | motivo do erro | - | | | |
| 15 | Crie uma nota sobre angina | criar nota | angina | | | |
| 16 | Quero uma anotação nova sobre hipertensão | criar ou abrir nota | hipertensão | | | |
| 17 | Faz uma nota sobre potássio | criar nota | potássio | | | |
| 18 | Abre a minha nota sobre hipertensão | abrir nota | hipertensão | | | |
| 19 | Mostra o que eu já anotei sobre diurético | abrir nota | diurético | | | |
| 20 | Isso tem relação com aquela nota anterior | ligar notas | - | | | |
| 21 | Liga isso com a anotação de hipertensão | ligar notas | hipertensão | | | |
| 22 | Isso se relaciona com o que anotei sobre diurético | ligar notas | diurético | | | |
| 23 | Bom dia | resumo do dia | - | | | |
| 24 | Começar minhas revisões | abrir revisões | - | | | |
| 25 | Abrir meu calendário | abrir calendário | - | | | |
| 26 | Anote que a aula termina na sexta | anotar | - | | | |
| 27 | Tocar uma música | nenhuma ação | - | | | |
| 28 | O professor disse que a pressão varia ao longo do dia | nenhuma ação | - | | | |
| 29 | Mandar um e-mail para a turma | nenhuma ação | - | | | |
| 30 | Que horas são em Lisboa | nenhuma ação | - | | | |

**Aprovação:** pelo menos 27 de 30 intenções certas (90%) e 80% dos conceitos certos (só nas linhas que têm conceito). Confira no painel da Cloudflare que o gasto é zero.

Resultado: intenções __/30 · conceitos __/__ · data ____
