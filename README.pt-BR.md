# Old Dragon 2: SRD

O sistema Old Dragon 2ª Edição para o Gravewright VTT, feito a partir do Documento de Referência do Sistema (SRD). **0.1.0 Alpha**.

[English](README.md) · [Baixar ZIP](https://github.com/Gravewright/old-dragon-2a-srd/releases/tag/v0.1.0) · [Notas da versão](docs/releases/0.1.0.md) · [Relatar um problema](https://github.com/Gravewright/old-dragon-2a-srd/issues)

Um pacote só traz as fichas de personagem, monstro e item, os compêndios do SRD, a criação de personagem, a ordem de combate e as rolagens do jogo.

Este é um material compatível. Não é oficial nem endossado pela Old Dragon Editora. Não traz o logo do Old Dragon nem imagens, descrições ou textos de ambientação dos livros.

## Requisitos

| Componente | Versão |
| --- | --- |
| [Gravewright VTT](https://github.com/Gravewright/gravewright/releases) | **0.6.0 ou mais recente** |
| [Translator](https://github.com/Gravewright/translator), para a interface em português ou espanhol | **0.1.8 ou mais recente** |

A interface está em inglês, português e espanhol. Os dados das regras estão em português, a língua do SRD.

## Instalação

1. Baixe o ZIP da [release](https://github.com/Gravewright/old-dragon-2a-srd/releases/tag/v0.1.0) e confira o SHA-256.
2. O dono da instalação abre **Sistemas → Instalar sistema → Instalar de ZIP**.
3. Crie uma mesa com **Old Dragon 2: SRD**.
4. Para português ou espanhol, ligue o Translator na mesa. Cada usuário escolhe o idioma em **Configurações → Preferências**.

## Conteúdo

| Compêndio | Registros |
| --- | --- |
| Raças, classes e especializações | 6, 4 e 16 |
| Armas e munições, armaduras, equipamentos | 28, 7 e 65 |
| Itens mágicos | 105 |
| Magias | 151 |
| Monstros e pessoas | 202 e 55 |

O SRD vai até o nível 10, e as classes também.

## Personagens

- **Criar personagem** passa por atributos, raça, classe, especialização, escolhas, magias e equipamento. Estão disponíveis os estilos de atributos do SRD e os valores digitados.
- **Subir de nível** abre quando o XP é suficiente. Rola o dado de vida uma vez e mostra o que o nível traz.
- **Configurações → Preferências → Old Dragon 2: SRD** tem uma caixa para o SRD, uma para cada módulo de conteúdo instalado e uma para os compêndios da mesa. Todos os livros marcados valem juntos na criação, na subida de nível e na busca.
- Os favoritos vêm primeiro na aba principal. O **modo de edição** mostra os campos e os ajustes. **Ler**, no menu **⋮** de uma linha, mostra a regra completa.
- **Novo dia** devolve pontos de vida, usos diários e magias memorizadas.

## Dinheiro e viagem

- Mercadores, baús e saques da mesa mudam a ficha do personagem. Os preços são os do SRD. Itens mágicos não têm preço nele, então o mestre define.
- A viagem começa com movimento 9 por dia e os custos de terreno da tabela 6.12 do SRD. O mestre muda isso no mapa, para um grupo com outro movimento, uma trilha ou uma estrada.

## Combate

- **Iniciativa:** 1d20 contra Destreza ou Sabedoria, o que for maior. Quem passa age antes dos monstros; quem falha age depois.
- **Ataques e dano:** dificuldade, acerto crítico, erro crítico, ataque furtivo e munição. O mestre vê o resultado contra a CA do alvo.
- **Jogadas de proteção:** a janela de dano rola JPD, JPC ou JPS para cada alvo e reduz o dano à metade quando a regra manda.
- **Áreas:** a magia com raio é mirada no mapa com mouse, toque ou teclado, e quem está dentro já vem marcado na janela de dano.
- **0 pontos de vida:** o personagem agoniza e testa no fim de cada rodada. A caveira só aparece no token quando ele morre.
- Armadilha, Furtividade e Punga começam como rolagens para o mestre. O VTT também mostra a rolagem privada a quem a fez; para manter o segredo, o mestre rola pela ficha do personagem.

## Desenvolvimento

```sh
node --test tests/*.test.mjs
python3 scripts/build.py
python3 scripts/validate_package.py
```

`scripts/import_srd.py` refaz os compêndios a partir dos capítulos do SRD em Markdown. Os testes de navegador em `tests/e2e` precisam de uma cópia do Gravewright e do Playwright; `review_server.py` abre uma mesa descartável para eles.

## Licença

O código está sob MIT. Os dados das regras estão sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br), sem restrição adicional. Veja [LICENSE.md](LICENSE.md) e [NOTICE.md](NOTICE.md).

> Old Dragon 2ª Edição © 2023 da Old Dragon Editora está licenciado sob CC BY-SA 4.0 e é uma criação de Antonio Sá Neto, Dan Ramos e Fabiano Neme baseado nos originais de Gary Gygax e Dave Arneson.
