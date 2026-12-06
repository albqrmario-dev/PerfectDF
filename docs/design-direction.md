# PerfectDF interface

The editor uses the logo’s blue (#003ffd), a navy welcome area, floating document artwork, and a gallery of tool cards. Source Sans 3 serves both headings and controls. Fonts and artwork are local assets; the interface adds no external runtime requests.

## Colors and appearance

- Brand and primary actions: #003ffd; hover: #0032cc.
- Light surfaces: #ffffff and #f3f7fd; text: #14243d; secondary text: #5c6b82.
- Selected tools: #eaf1ff with a blue border.
- Dark surfaces: #091426 and #13213a; text: #edf3ff; accessible accent: #93b5ff.

The initial appearance follows the system. A manual choice persists between visits and is shared with the license page. PDF pages, signature ink, and exported files retain their original colors.

## Navigation and layout

The left sidebar has been removed. Eight category cards expose all tools: Páginas, Texto, Anotações e assinaturas, Formulários, Proteção e tamanho, Juntar PDFs, Converter arquivos, and Comparar e processar em lote. Choosing a card shows that category’s action buttons in the editing controls. The active category and action remain highlighted.

Desktop, before opening a document:

    [logo]                                 [local processing] [theme]
    [welcome message + choose PDF]         [document artwork       ]
    [pages card]       [text card]          [annotations card       ]
    [forms card]       [protection card]    [merge card             ]
    [conversion card]  [comparison and batch card                  ]
    [document status and source/license links                      ]

Desktop, while editing:

    [logo]                                 [local processing] [theme]
    [file details                          ] [selected tool        ]
    [eight compact category cards          ] [available actions    ]
    [original / preview + page controls    ] [settings              ]
    [document                             ] [preview and download ]
    [document status and source/license links                      ]

On phones and tablets up to 800 px, cards use two columns. With a document open, file details and compact category cards come first, then settings and actions, then the PDF viewer. Controls stay in normal flow and do not cover the document. The welcome view places the upload area above the tool gallery.

## Interaction and validation

Tool cards are native buttons with accessible names and pressed states. Action buttons remain available before a document is opened, after selecting a category. The merge tool accepts multiple files without a single document already open. Keyboard focus is visible, reduced motion is respected, and document surfaces stay independent from the interface theme.

Category names follow their visible text, including descriptions while those are shown. The PDF scroll area is focusable and named, and icon-only remove, zoom and close actions have explicit names. Automated axe checks cover WCAG A/AA rules in both themes, before and after opening a document and while filling forms or reading extracted text.

Run `npm run check` to build the distributable, verify the PDF engine and bundled licenses/sources, run Python tests, and run browser regressions. Chromium runs the full suite; Firefox and WebKit run the common PDF flows. Axe audits run in Chromium and WebKit; the README documents the current native crash in the Firefox driver. `npm run test:package` validates the Python wheel outside the checkout. Browser coverage includes switching tools, PDF previews/downloads, signatures, forms, theme persistence, and responsive card navigation.
