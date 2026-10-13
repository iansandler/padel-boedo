# Pádel Boedo — sistema de diseño

Dirección (oct-2026): **sobria, adulta, de una sola tinta.** Referencias: Apple Sports, Ajustes de iOS,
apps de banca bien hechas. Lo que hace que una app se vea "infantil" y acá NO va: colores porque sí,
píldoras de colores con íconos, íconos dentro de botones de texto, círculos con íconos al inicio de
cada fila, avatares de colores, radios de burbuja, pesos 750/800, signos de exclamación y emojis.

## Reglas

1. **Color = significado.** Neutros grafito para todo. Color solo para: a favor / en contra
   (`--positive` / `--negative`), aviso (`--warning`), y datos de un partido (pareja A/B:
   `--team-a` / `--team-b`). Nunca para decorar. El verde pelota de la marca vive solo en el
   ícono de la app. En la UI, "vos" = avatar en tinta invertida; en listas sin avatar, el nombre
   en semibold.
2. **Acción principal = tinta invertida** (`Button variant="primary"`: negro en claro, blanco en
   oscuro). Una sola por pantalla o panel. Lo demás: `secondary` (gris), `subtle` (texto gris),
   `tertiary` (texto en tinta), `danger` (borde fino + texto rojo).
3. **Sin íconos en botones con texto ni en `Option`.** Los `IconButton` de solo ícono (compartir,
   ⋯, atrás, cerrar, configurar) sí. Íconos de lucide con `strokeWidth` 1.75–2.
4. **Listas sin círculos con íconos.** Si la fila es una fecha, `DateTile` (22 / OCT). Si es una
   persona, `Avatar` (neutro; "vos" en tinta invertida). Si es un ajuste, sin `leading`.
5. **Estados como punto + texto** (`Status tone="positive|warning|negative|info"`), no como
   píldora llena. `Pill` queda para etiquetas chicas y cuadradas ("Invitado") — sin ícono.
6. **Tipografía**: pesos solo con `var(--w-regular|medium|semibold|bold)`; `bold` solo en títulos
   de pantalla. Rótulos de sección / datos: `.t-label` (11px, mayúsculas, espaciado, text-3).
   Números con `.num` (tabulares).
7. **Radios**: tarjetas 14 (`--r-lg`), botones 12 (`--r-md`), chips 12, etiquetas 5 (`--r-xs`),
   paneles 18. Nada de `--r-full` salvo avatares, switches y puntos.
8. **Copy**: corto, sin "¡…!", sin emojis en la UI (en mensajes de WhatsApp, a lo sumo uno al
   principio). Una cifra grande por tarjeta, la que importa.
9. **Tokens**: ningún color, peso ni radio suelto en CSS de página. `--accent*` es un alias
   histórico de la tinta (`--primary`): en CSS nuevo usar `--primary` / `--on-primary` /
   `--text-1` / `--surface-*`.
10. **Claro por defecto.** Oscuro solo si el usuario lo elige (Perfil › Apariencia), vía
    `:root[data-theme='dark']`. Todo tiene que verse bien en los dos.

## Piezas (src/ui)

`Button` (primary/secondary/tonal/tertiary/subtle/ghost/danger), `IconButton`, `Card` (flush/hero/
muted), `Section` (título en `.t-label`), `ListRow` (leading/trailing/chevron/me/avatar), `Avatar`,
`DateTile`, `Status`, `Pill`, `Chip`, `Segmented`, `Sheet`, `Option`, `Field`, `MoneyInput`,
`Switch`, `Stat`, `ScoreBoard`, `ScoreInput`, `ProbabilityBar`, `EmptyState` (ícono opcional: solo
para errores), `Notice`, `Skeleton`, `useToast`.

Chip elegido = relleno gris; sin elegir = borde fino. Los botones de texto (`subtle` / `tertiary`)
al borde de una fila o de un encabezado de sección alinean su texto con el contenido (margen
negativo que compensa el padding).
