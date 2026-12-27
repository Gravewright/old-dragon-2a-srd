/** Whose rules these are: the publisher's own attribution text, the two seals and the authors. */
export const ATTRIBUTION={title:'Old Dragon 2ª edição',titleUrl:'http://olddragon.com.br',owner:'Old Dragon Editora',licence:'CC BY-SA 4.0',licenceUrl:'http://creativecommons.org/licenses/by-sa/4.0/?ref=chooser-v1',authors:['Antonio Sá Neto','Dan Ramos','Fabiano Neme']};
export function about(doc,t,host){
  const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  const link=(text,href,rel)=>{const node=make('a','',text);node.href=href;node.target='_blank';node.rel=rel;return node;};
  const section=make('section','od2-about'),seals=make('div','od2-about-seals'),line=make('p');section.lang='pt-BR';
  for(const [path,alt,cls] of [['assets/compatible-od2.svg','Compatível com Old Dragon 2',''],['assets/by-sa.svg','CC BY-SA 4.0','od2-about-licence']]){const image=make('img',cls);image.alt=alt;image.src=host.assets.url(path);seals.append(image);}
  // The licence text of the publisher stays word for word in every language.
  line.append(link(ATTRIBUTION.title,ATTRIBUTION.titleUrl,'dct:title cc:attributionURL noopener noreferrer'),' da ',make('span','',ATTRIBUTION.owner),' está licenciado sob ',link(ATTRIBUTION.licence,ATTRIBUTION.licenceUrl,'license noopener noreferrer'));
  const credits=make('p','',t('about.authors',{names:new Intl.ListFormat(host.i18n.locale||'en').format(ATTRIBUTION.authors)})),unofficial=make('p','',t('about.unofficial'));credits.lang=unofficial.lang=host.i18n.locale||'en';
  section.append(seals,line,credits,unofficial);return section;
}
