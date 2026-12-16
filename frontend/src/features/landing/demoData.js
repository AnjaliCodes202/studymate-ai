/**
 * Preloaded academic sample data for StudyMate's pre-authentication interactive demo.
 * Fully deterministic, client-side, zero external API calls or user data required.
 */

export const DEMO_DOCUMENTS = [
    {
        id: 'cs201',
        courseCode: 'CS201',
        courseName: 'Data Structures & Algorithms',
        title: 'Lecture 14: Self-Balancing Binary Search Trees (AVL)',
        instructor: 'Prof. A. Sharma',
        semester: 'Spring 2026',
        fileType: 'PDF Document (42 pages)',
        fileSize: '3.4 MB',
        readingTime: '12 min read',
        ingestTime: '1.2s',
        status: 'Decomposed & Verified',
        rawExcerpt: `An AVL tree is a self-balancing binary search tree (BST) named after inventors Adelson-Velsky and Landis. In an AVL tree, the heights of the two child subtrees of any node differ by at most one; if at any time they differ by more than one, rebalancing is done via tree rotations to restore this property.

The balance factor BF(node) is defined as:
BF(node) = Height(LeftSubtree) - Height(RightSubtree)

For any node v in an AVL tree, BF(v) must strictly belong to {-1, 0, +1}. When an insertion or deletion causes |BF(v)| >= 2, four rotation cases are identified:
1. Left-Left (LL): A single right rotation about the unbalanced node.
2. Right-Right (RR): A single left rotation about the unbalanced node.
3. Left-Right (LR): A double rotation (left rotation on left child, then right rotation on root).
4. Right-Left (RL): A double rotation (right rotation on right child, then left rotation on root).

Because the height of an AVL tree with n nodes is strictly bounded by 1.44 * log2(n), search operations are guaranteed to complete in O(log n) worst-case time, overcoming the O(n) degeneration observed in uncalibrated BSTs.`,
        summary: {
            overview: "AVL trees solve BST worst-case O(n) degeneration by enforcing a strict height-balance invariant: for every node, the height difference between left and right subtrees must never exceed 1. Any imbalance triggered by insertion or deletion is immediately repaired via local single or double rotations in O(1) pointer updates.",
            keyConcepts: [
                {
                    title: "Balance Factor (BF) Invariant",
                    desc: "BF(v) = Height(Left) - Height(Right). Must strictly remain within {-1, 0, +1} across every active tree vertex.",
                    tag: "Core Invariant"
                },
                {
                    title: "Four Canonical Rotation Cases",
                    desc: "Single rotations (LL/RR) restore balance when insertion occurs in outer branches. Double rotations (LR/RL) resolve inner zigzag insertions.",
                    tag: "Rebalancing"
                },
                {
                    title: "Strict O(log n) Search Guarantee",
                    desc: "Maximum tree height is mathematically capped at 1.44 · log2(n), guaranteeing logarithmic search even under worst-case insertion sequences.",
                    tag: "Complexity"
                }
            ],
            formulas: [
                {
                    name: "Balance Factor Equation",
                    equation: "BF(v) = h_L(v) - h_R(v) \\in \\{-1, 0, +1\\}",
                    note: "Evaluated post-insertion on all ancestors of the newly inserted leaf."
                },
                {
                    name: "Maximum Height Bound",
                    equation: "Height(n) \\leq 1.440 \\log_2(n + 2) - 0.328",
                    note: "Fibonacci tree represents the most sparse valid AVL tree."
                }
            ],
            terminologies: [
                { term: "Left-Right (LR) Rotation", def: "A composite rotation where a left rotation is performed on the left child, followed by a right rotation on the root." },
                { term: "Degenerate BST", def: "A binary search tree that has deteriorated into a linear linked list with O(n) search lookup time." },
                { term: "Pivot Node", def: "The lowest ancestor node whose balance factor becomes -2 or +2 after an insertion or deletion." }
            ]
        },
        qaPairs: [
            {
                question: "What triggers a double Left-Right (LR) rotation?",
                answer: "A double Left-Right (LR) rotation is triggered when a new node is inserted into the *right subtree* of the *left child* of the pivot node, causing the pivot's balance factor to become +2 while its left child has a balance factor of -1.",
                citation: "CS201 Lecture 14 Notes • Section 3.2 (Rebalancing Invariants)",
                confidence: "100% Grounded in Course Material"
            },
            {
                question: "Why is AVL search faster than standard BST worst-case?",
                answer: "Standard BSTs can degenerate into a linear chain with O(n) search time if keys are inserted in sorted order. AVL trees strictly cap the maximum tree height at ~1.44 · log2(n), guaranteeing that search, insertion, and deletion always take O(log n) time.",
                citation: "CS201 Lecture 14 Notes • Section 4.1 (Complexity Proofs)",
                confidence: "100% Grounded in Course Material"
            },
            {
                question: "How many rotations are required during a node deletion?",
                answer: "Unlike insertion (which requires at most one single or double rotation), deletion in an AVL tree can propagate balance changes upward along the entire path to the root, requiring up to O(log n) rotations in the worst case.",
                citation: "CS201 Lecture 14 Notes • Section 5.3 (Deletion Mechanics)",
                confidence: "100% Grounded in Course Material"
            }
        ],
        flashcards: [
            {
                id: 1,
                front: "What is the allowable range for an AVL node's Balance Factor?",
                back: "Strictly {-1, 0, +1}. The balance factor is calculated as Height(Left Subtree) - Height(Right Subtree).",
                badge: "Core Definition",
                interval: "Review: 4 days"
            },
            {
                id: 2,
                front: "Which rotation case resolves an insertion into the right subtree of the right child?",
                back: "Single Left Rotation (RR Case). It shifts the right child into the parent position in O(1) pointer updates.",
                badge: "Rotations",
                interval: "Review: 2 days"
            },
            {
                id: 3,
                front: "What is the worst-case search complexity of an AVL tree with n nodes?",
                back: "O(log n). The height is bounded by approximately 1.44 log2(n), preventing degeneration.",
                badge: "Asymptotics",
                interval: "Review: 7 days"
            }
        ],
        quiz: {
            question: "When a node insertion occurs in the right subtree of a left child causing an AVL tree imbalance (+2), which rotation sequence restores balance?",
            options: [
                { label: "A", text: "Single Right Rotation (LL)", isCorrect: false },
                { label: "B", text: "Double Left-Right Rotation (LR)", isCorrect: true },
                { label: "C", text: "Double Right-Left Rotation (RL)", isCorrect: false },
                { label: "D", text: "Single Left Rotation (RR)", isCorrect: false }
            ],
            explanation: "An insertion into the inner grandchild (right child of left child) creates a zigzag configuration. This requires a double rotation: first a left rotation on the left child, followed by a right rotation on the unbalanced parent node."
        }
    },
    {
        id: 'bio110',
        courseCode: 'BIO110',
        courseName: 'Molecular Cell Biology',
        title: 'Lecture 08: Cellular Respiration & ATP Synthesis',
        instructor: 'Dr. C. Henderson',
        semester: 'Spring 2026',
        fileType: 'Course Slide Deck (36 slides)',
        fileSize: '4.8 MB',
        readingTime: '9 min read',
        ingestTime: '0.9s',
        status: 'Decomposed & Verified',
        rawExcerpt: `Cellular respiration is a collection of metabolic reactions that convert biochemical energy from nutrients into adenosine triphosphate (ATP), releasing waste products. The overall process comprises four sequential phases:
1. Glycolysis (Cytosol): Cleaves 1 glucose molecule into 2 pyruvates, yielding a net of 2 ATP and 2 NADH.
2. Pyruvate Oxidation (Mitochondrial Matrix): Converts pyruvate to acetyl-CoA, releasing CO2 and producing 1 NADH per pyruvate.
3. Citric Acid Cycle / Krebs Cycle: Oxidizes acetyl-CoA to produce 2 ATP, 6 NADH, and 2 FADH2 per original glucose.
4. Oxidative Phosphorylation & Chemiosmosis (Inner Mitochondrial Membrane): Electron transport chain (ETC) creates a proton gradient across the inner membrane.

ATP Synthase acts as a molecular turbine, utilizing the proton-motive force (PMF) to phosphorylate ADP into ATP. Under optimal stoichiometric coupling, one glucose molecule yields approximately 30 to 32 ATP molecules.`,
        summary: {
            overview: "Cellular respiration converts glucose into ATP across four tightly coupled stages: Glycolysis, Pyruvate Oxidation, the Citric Acid Cycle, and Oxidative Phosphorylation. The majority of cellular ATP is synthesized during chemiosmosis, where ATP Synthase harnesses the electrochemical proton gradient generated across the inner mitochondrial membrane.",
            keyConcepts: [
                {
                    title: "Proton-Motive Force (PMF)",
                    desc: "Complexes I, III, and IV pump H+ ions into the intermembrane space, generating both a chemical (pH) and electrical voltage gradient.",
                    tag: "Bioenergetics"
                },
                {
                    title: "ATP Synthase Rotary Catalysis",
                    desc: "Proton flow through the F0 rotor drives mechanical rotation of the gamma subunit within the catalytic F1 headpiece, driving ADP + Pi phosphorylation.",
                    tag: "Enzyme Kinetics"
                },
                {
                    title: "Theoretical vs. Net ATP Yield",
                    desc: "While theoretical maximum is 36-38 ATP, proton leakage and active transport costs result in a realistic net yield of 30-32 ATP per glucose.",
                    tag: "Stoichiometry"
                }
            ],
            formulas: [
                {
                    name: "Net Cellular Respiration Reaction",
                    equation: "C_6H_{12}O_6 + 6 O_2 \\longrightarrow 6 CO_2 + 6 H_2O + \\sim 30\\text{--}32 \\text{ ATP}",
                    note: "Thermodynamic free energy change ΔG°' = -686 kcal/mol (-2870 kJ/mol)."
                },
                {
                    name: "ATP Synthase H+ Stoichiometry",
                    equation: "\\sim 4 H^+ \\text{ translocated per } 1 \\text{ ATP synthesized}",
                    note: "3 H+ for F0 rotation + 1 H+ for inorganic phosphate symport."
                }
            ],
            terminologies: [
                { term: "Chemiosmosis", def: "The movement of ions across a semipermeable membrane down their electrochemical gradient, specifically generating ATP via ATP Synthase." },
                { term: "Ubiquinone (Coenzyme Q)", def: "A lipid-soluble electron carrier that transports electrons from Complexes I & II to Complex III within the inner mitochondrial membrane." },
                { term: "Cytochrome c", def: "A small water-soluble hemeprotein in the intermembrane space transferring single electrons between Complex III and Complex IV." }
            ]
        },
        qaPairs: [
            {
                question: "What is the direct energy source that powers ATP Synthase?",
                answer: "ATP Synthase is powered directly by the **proton-motive force (PMF)**—an electrochemical gradient of H+ ions accumulated in the mitochondrial intermembrane space, rather than direct substrate-level phosphorylation.",
                citation: "BIO110 Lecture 08 Slide Deck • Slide 24 (Chemiosmotic Hypothesis)",
                confidence: "100% Grounded in Course Material"
            },
            {
                question: "Why does FADH2 generate less ATP than NADH?",
                answer: "NADH donates its electrons to Complex I, allowing its electrons to pump protons across Complexes I, III, and IV (~10 H+ total). FADH2 enters downstream at Complex II (which does not pump protons), resulting in fewer protons pumped (~6 H+ total) and thus producing ~1.5 ATP versus ~2.5 ATP for NADH.",
                citation: "BIO110 Lecture 08 Slide Deck • Slide 19 (ETC Complex Stoichiometry)",
                confidence: "100% Grounded in Course Material"
            },
            {
                question: "What happens to the electron transport chain if oxygen is absent?",
                answer: "Oxygen is the terminal electron acceptor at Complex IV. Without oxygen, the ETC backs up, NADH and FADH2 cannot be re-oxidized to NAD+ and FAD, stopping the Krebs Cycle and shifting the cell to anaerobic lactic acid or ethanol fermentation.",
                citation: "BIO110 Lecture 08 Slide Deck • Slide 31 (Anaerobic Transitions)",
                confidence: "100% Grounded in Course Material"
            }
        ],
        flashcards: [
            {
                id: 1,
                front: "Where does Glycolysis occur within the eukaryotic cell?",
                back: "In the Cytosol (Cytoplasm). It does not require oxygen or membrane-bound organelles.",
                badge: "Cellular Geography",
                interval: "Review: 5 days"
            },
            {
                id: 2,
                front: "What is the final electron acceptor in aerobic cellular respiration?",
                back: "Molecular Oxygen (O2), which accepts electrons and protons to form water (H2O).",
                badge: "ETC Pathways",
                interval: "Review: 3 days"
            },
            {
                id: 3,
                front: "Approximately how many ATP molecules are produced per glucose molecule under aerobic conditions?",
                back: "Approximately 30 to 32 ATP molecules (accounting for proton leakage and transport costs).",
                badge: "Bioenergetics",
                interval: "Review: 6 days"
            }
        ],
        quiz: {
            question: "Which enzyme complex in the electron transport chain does NOT pump protons across the inner mitochondrial membrane?",
            options: [
                { label: "A", text: "Complex I (NADH Dehydrogenase)", isCorrect: false },
                { label: "B", text: "Complex II (Succinate Dehydrogenase)", isCorrect: true },
                { label: "C", text: "Complex III (Cytochrome bc1)", isCorrect: false },
                { label: "D", text: "Complex IV (Cytochrome c Oxidase)", isCorrect: false }
            ],
            explanation: "Complex II (Succinate Dehydrogenase) transfers electrons from FADH2 to ubiquinone without spanning the entire membrane thickness, so it does not contribute to the proton gradient across the inner membrane."
        }
    }
];
