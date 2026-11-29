# NYM — un écosystème extraterrestre vivant

Une fenêtre sur un marécage bioluminescent. Pas de score ni de mission : on regarde, on écoute, et parfois quelque chose passe.

**Ouvrir :** https://legersas47-ship-it.github.io/nym/

## Installer sur l'iPhone

1. Ouvrir l'adresse ci-dessus dans **Safari**.
2. Toucher le bouton **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Lancer NYM depuis son icône (plein écran), puis toucher **Entrer** pour activer le son.

## Utilisation

| Geste | Effet |
|---|---|
| Toucher le paysage | Afficher l'heure et la date |
| Appui long | Ouvrir les réglages (même commandes masquées) |
| Glisser verticalement à gauche / à droite | Lumière / volume |
| Croissant en bas à droite | Mode nuit |
| Cercle pointillé | Réglages |

## Limites sur iOS

- Rien ne tourne quand l'iPhone est verrouillé ou que NYM est en arrière-plan. Au retour, le climat écoulé est **estimé** (6 heures au maximum).
- Une page web ne peut pas régler la luminosité de l'écran ni ouvrir les Réglages. NYM assombrit son propre rendu.
- « Garder l'écran allumé » repose sur l'API Screen Wake Lock : Safari 16.4 ou plus récent, et iOS 18.4 ou plus récent pour qu'elle fonctionne dans l'application installée. Sinon, allonger le verrouillage automatique dans Réglages → Luminosité et affichage.
- Le son exige un premier toucher. Sur les versions anciennes d'iOS, l'interrupteur silencieux peut le couper.
- Pour une longue contemplation, laisser l'iPhone branché.

## Le voyage

- La première escale est NYM. Ensuite, **chaque matin à partir de 5 h** (heure locale), un autre monde attend : couleurs, géante du ciel, relief, végétation, climat et faune changent. Si l'application est restée ouverte, le passage se fait en fondu ; sinon à la réouverture.
- **Le ciel bouge** (`js/sky.js`) : la géante tourne sur elle-même, change de phase et traverse le ciel en 38 minutes environ ; des satellites et des lunes gravitent. Les positions suivent l'horloge réelle.
- **Le monde pousse :** des plantes percent et grandissent au fil des heures, plus vite quand il a plu.
- **Les espèces évoluent :** d'une escale à l'autre, de petites mutations s'additionnent (taille, allure, nombre de pattes, d'anneaux ou de filaments, crêtes).
- Les réglages permettent de rester sur un monde ou de repartir tout de suite. Il n'y a pas de retour en arrière, sauf à tout recommencer depuis NYM.

## Le monde

- **Climat** (`js/sim.js`) : calme, brise, vent, brume, bruine, pluie forte, orage lointain. Les transitions sont pondérées par l'humidité. Après la pluie, les feuilles gouttent, la brume monte et les insectes sortent.
- **Faune** (`js/fauna.js`) : essaims lumineux (trois sortes), méduses aériennes, mirelles amphibies, lueurs aquatiques, un arpenteur, un brouteur, et des espèces rares jamais annoncées.
- **Végétation** (`js/flora.js`) : chaque organisme a son rythme, sa raideur et sa réaction à la pluie.
- **Son** (`js/audio.js`) : entièrement synthétisé avec Web Audio, sans fichier ni boucle enregistrée.
- **Mémoire** : réglages, voyage, climat, humidité, pousses, corolles, animaux présents et espèces rencontrées sont conservés. Après une courte absence, les animaux ont poursuivi leur route ; au-delà de 10 minutes, les voyageurs sont partis. Au retour, une phrase résume ce qui a changé. Cette mémoire reste sur l'appareil ; Safari et l'application installée ont chacun la leur.

## Mode d'essai

Pour ne pas attendre la pluie, ajouter à l'adresse :

- `?meteo=` suivi de `calme`, `brise`, `vent`, `brume`, `bruine`, `pluie` ou `orage` ;
- `?faune=` suivi de `veilleur`, `raie` ou `dormeur` (attention, cela gâche la surprise) ;
- `?monde=` suivi d'un numéro d'escale, pour un aperçu qui n'enregistre rien.

Ils se combinent : `?meteo=brume&monde=3`.

## Développement

Aucune dépendance ni étape de construction.

```
python -m http.server 8765
```

À chaque nouveau fichier, l'ajouter à la liste de `sw.js` et incrémenter le nom du cache.

Textes, images et sons sont générés par le code du projet.
