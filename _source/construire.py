#!/usr/bin/env python3
"""Assemble les pages du site : un modèle + un fichier de textes par langue.

    python3 _source/construire.py

Pour corriger un texte : modifier _source/textes/fr.json (ou une autre langue), puis relancer.
Pour ajouter une langue : copier textes/en.json, le traduire, ajouter une ligne à LANGUES et à DRAPEAUX, relancer.

Ne jamais modifier à la main les pages produites (index.html, about.html, fr/...) : elles sont réécrites.
Dans les textes, garder tels quels les {n}, {name}... et les balises <...>. Une entrée à plusieurs formes
({"one": ..., "other": ...}) s'accorde avec le nombre {n}.
Si un texte manque ou diffère par ses {…} ou ses balises, rien n'est écrit et l'erreur est affichée.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

SITE = 'https://colorblindplay.com/'                 # adresse principale ; CNAME la déclare à GitHub
REFERENCE = 'fr'
AILLEURS = 'en'                                      # langue proposée à ceux qui n'en ont aucune de la liste
LANGUES = {
    'en': dict(nom='English', dossier='', region='en_US', apropos='about.html', types='types-of-color-blindness.html', contact='contact.html'),
    'fr': dict(nom='Français', dossier='fr/', region='fr_FR', apropos='a-propos.html', types='types-de-daltonisme.html', contact='contact.html'),
    'de': dict(nom='Deutsch', dossier='de/', region='de_DE', apropos='ueber.html', types='arten-der-farbenblindheit.html', contact='kontakt.html'),
    'es': dict(nom='Español', dossier='es/', region='es_ES', apropos='acerca-de.html', types='tipos-de-daltonismo.html', contact='contacto.html'),
    'it': dict(nom='Italiano', dossier='it/', region='it_IT', apropos='info.html', types='tipi-di-daltonismo.html', contact='contatti.html'),
    'ja': dict(nom='日本語', dossier='ja/', region='ja_JP', apropos='about.html', types='types-of-color-blindness.html', contact='contact.html'),
}
# Modèle : (nom de la page dans LANGUES, image de partage ; à défaut, apercu.jpg du dossier de la langue).
MODELES = {
    'index.html': (None, None),
    'types.html': ('types', 'images/share-types-of-color-blindness.jpg'),
    'a-propos.html': ('apropos', None),
    'contact.html': ('contact', None),
}
BANDES = '<path fill="{}" d="M0 0h{l}v{h}H0z"/><path fill="{}" d="M{x} {y}h{l}v{h}H{x}z"/><path fill="{}" d="M{x2} {y2}h{l}v{h}H{x2}z"/>'
debout = lambda *c: BANDES.format(*c, l=10, h=20, x=10, y=0, x2=20, y2=0)
couche = lambda *c: BANDES.format(*c, l=30, h=6.7, x=0, y=6.67, x2=0, y2=13.33)
DRAPEAUX = {                                         # dessinés ici : les drapeaux emoji n'existent pas sous Windows
    'en': '<path fill="#012169" d="M0 0h30v20H0z"/><path stroke="#fff" stroke-width="4" d="M0 0l30 20M30 0L0 20"/><path stroke="#c8102e" stroke-width="1.6" d="M0 0l30 20M30 0L0 20"/>'
          '<path stroke="#fff" stroke-width="6.6" d="M15 0v20M0 10h30"/><path stroke="#c8102e" stroke-width="4" d="M15 0v20M0 10h30"/>',
    'fr': debout('#000091', '#fff', '#e1000f'),
    'de': couche('#000', '#d00', '#ffce00'),
    'es': '<path fill="#aa151b" d="M0 0h30v20H0z"/><path fill="#f1bf00" d="M0 5h30v10H0z"/>',
    'it': debout('#009246', '#fff', '#ce2b37'),
    'ja': '<path fill="#fff" d="M0 0h30v20H0z"/><circle cx="15" cy="10" r="6" fill="#bc002d"/>',
}
FORMES = {'zero', 'one', 'two', 'few', 'many', 'other'}
SOURCE = Path(__file__).resolve().parent
RACINE = SOURCE.parent
SCRIPTS = ('app.js', 'jeux.js')
# Formulaire de contact : messages et réglages sur https://formspree.io. L'adresse mail n'apparaît pas dans la page.
FORMULAIRE = 'https://formspree.io/f/xvkrvndp'
# Compteur de visites, sans cookies. Chiffres : https://colorblindplay.goatcounter.com
# Version figée : le navigateur refuse le fichier s'il ne correspond plus à cette empreinte.
COMPTEUR = ('<script data-goatcounter="https://colorblindplay.goatcounter.com/count" async src="https://gc.zgo.at/count.v5.js" crossorigin="anonymous" '
            'integrity="sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ"></script>')
erreurs = []


def lire(chemin):
    return chemin.read_text(encoding='utf8')


def textes(code):
    try:
        sections = json.loads(lire(SOURCE / 'textes' / f'{code}.json'))
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f'{code}.json illisible : {e}')
    tout = {}
    for section in sections.values():
        for cle in section.keys() & tout.keys():
            erreurs.append(f'{code} : « {cle} » est écrit deux fois')
        tout.update(section)
    return tout


def pluriel(x):
    return isinstance(x, dict) and 'other' in x and x.keys() <= FORMES


def marques(t):
    """Ce qu'une traduction doit garder : les {…} et les balises."""
    return sorted(set(re.findall(r'\{\w+\}', t))), sorted(re.findall(r'<[^>]+>', t))


def comparer(code, cle, ref, x):
    if pluriel(ref) or pluriel(x):
        if not pluriel(x) or not pluriel(ref):
            erreurs.append(f'{code} : « {cle} » doit avoir une forme "other"')
        else:
            for forme, t in x.items():
                comparer(code, f'{cle}.{forme}', ref['other'], t)
    elif type(ref) is not type(x):
        erreurs.append(f'{code} : « {cle} » n’a pas la même structure')
    elif isinstance(ref, dict):
        for k in ref.keys() | x.keys():
            if k not in ref or k not in x:
                if not (k == 'was' or cle.startswith('shapes')):
                    erreurs.append(f'{code} : « {cle}.{k} » {"en trop" if k not in ref else "manque"}')
            else:
                comparer(code, f'{cle}.{k}', ref[k], x[k])
    elif isinstance(ref, list):
        if len(ref) != len(x):
            erreurs.append(f'{code} : « {cle} » a {len(x)} éléments au lieu de {len(ref)}')
        for i, (a, b) in enumerate(zip(ref, x)):
            comparer(code, f'{cle}.{i}', a, b)
    elif not x.strip():
        erreurs.append(f'{code} : « {cle} » est vide')
    elif marques(ref) != marques(x):
        erreurs.append(f'{code} : « {cle} » n’a pas les mêmes {{…}} ou balises que {REFERENCE}')


def cles_du_code(connues):
    """Les textes dont le code a besoin : ils sont joints à la page, les autres sont déjà dans le HTML."""
    code = '\n'.join(lire(RACINE / f) for f in SCRIPTS)
    cites = set(re.findall(r"'([\w.]+)'", code)) | set(re.findall(r'\bT\.(\w+)', code))
    debuts = tuple(re.findall(r"'(\w+\.)' \+", code))
    for cle in set(re.findall(r"\b(?:tr\(|T\[)'([\w.]+)'", code)) | set(re.findall(r'\bT\.(\w+)', code)):
        if cle not in connues and cle not in debuts:
            erreurs.append(f'le code demande « {cle} », absent de {REFERENCE}.json')
    return {c for c in connues if c in cites or c.startswith(debuts)}


def version(fichier):
    """Change avec le contenu : après une mise à jour, le navigateur ne garde pas l'ancien fichier."""
    return hashlib.sha256((RACINE / fichier).read_bytes()).hexdigest()[:8]


def fichier(modele, code):
    return LANGUES[code].get(MODELES[modele][0], 'index.html')


def adresse(modele, code):
    return SITE + LANGUES[code]['dossier'] + fichier(modele, code).removeprefix('index.html')


def page(modele, code, tout, du_code, langues):
    moi = LANGUES[code]
    racine = '../' * moi['dossier'].count('/')
    url = lambda c: adresse(modele, c)
    liens = [f'<link rel="canonical" href="{url(code)}">']
    liens += [f'<link rel="alternate" hreflang="{c}" href="{url(c)}">' for c in langues]
    liens += [f'<link rel="alternate" hreflang="x-default" href="{url(AILLEURS)}">']
    nomme = lambda c: f'<svg viewBox="0 0 30 20" aria-hidden="true">{DRAPEAUX[c]}</svg>{LANGUES[c]["nom"]}'
    autres = ' '.join(f'<a href="{racine}{LANGUES[c]["dossier"]}{fichier(modele, c)}" lang="{c}" hreflang="{c}">{nomme(c)}</a>' for c in langues if c != code)
    menu = f'<details><summary>{nomme(code)}</summary><div>{autres}</div></details>'
    fixes = {
        '@lang': code, '@region': moi['region'], '@url': url(code), '@liens': '\n'.join(liens), '@langues': menu, '@compteur': COMPTEUR, '@formulaire': FORMULAIRE,
        '@image': SITE + (MODELES[modele][1] or moi['dossier'] + 'apercu.jpg'), **{'@' + nom: moi[nom] for nom, _ in MODELES.values() if nom},
        '@textes': json.dumps({c: tout[c] for c in tout if c in du_code}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/'),
    }

    def remplir(m):
        cle = m[1]
        if cle.startswith('@fichier:'):
            f = cle.split(':')[1]
            return f'{racine}{f}?v={version(f)}'
        if cle in fixes:
            return fixes[cle]
        t, (groupe, _, element) = tout.get(cle), cle.partition('.')
        if t is None and isinstance(tout.get(groupe), dict):                   # types.d : l'élément « d » du texte « types »
            t = tout[groupe].get(element)
        if not isinstance(t, str):
            erreurs.append(f'{modele} demande « {cle} », absent de {code}.json')
            return ''
        if '"' in t and source.rfind('<', 0, m.start()) > source.rfind('>', 0, m.start()):     # texte placé dans une balise
            erreurs.append(f'{code} : « {cle} » ne peut pas contenir de guillemet droit "')
        return t

    source = lire(SOURCE / modele)
    html = re.sub(r'\{\{([@\w.:/-]+)\}\}', remplir, source)
    return html.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- Page produite par _source/construire.py : modifier _source, pas ce fichier. -->', 1)


def main():
    lus = {c: textes(c) for c in LANGUES}
    ref = lus[REFERENCE]
    for code, tout in lus.items():
        for cle in ref.keys() - tout.keys():
            erreurs.append(f'{code} : « {cle} » manque')
        for cle in tout.keys() - ref.keys():
            erreurs.append(f'{code} : « {cle} » en trop')
        for cle in ref.keys() & tout.keys():
            comparer(code, cle, ref[cle], tout[cle])
    du_code = cles_du_code(ref.keys())
    inutiles = {c for c in ref if c not in du_code and not any('{{' + c + '}}' in lire(SOURCE / m) for m in MODELES)}
    for cle in sorted(inutiles):
        erreurs.append(f'« {cle} » ne sert nulle part')
    sorties, plan = {}, []
    if not erreurs:
        for m in MODELES:
            for code in LANGUES:
                sorties[LANGUES[code]['dossier'] + fichier(m, code)] = page(m, code, lus[code], du_code, list(LANGUES))
                plan.append(adresse(m, code))
        sorties['sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{u}</loc></url>\n' for u in plan) + '</urlset>\n'
        sorties['robots.txt'] = f'User-agent: *\nAllow: /\nSitemap: {SITE}sitemap.xml\n'
        sorties['CNAME'] = SITE.split('/')[2] + '\n'
    if erreurs:
        print('\n'.join(sorted(set(erreurs))))
        sys.exit(f'{len(set(erreurs))} erreur(s) : rien n’a été écrit.')
    for nom, contenu in sorties.items():
        (RACINE / nom).parent.mkdir(exist_ok=True)
        (RACINE / nom).write_text(contenu, encoding='utf8')
    print(f'{len(ref)} textes, {len(LANGUES)} langues, {len(sorties)} fichiers écrits : ' + ', '.join(sorties))


if __name__ == '__main__':
    main()
