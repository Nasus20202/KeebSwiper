use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

#[derive(Default, Deserialize)]
#[serde(default)]
pub struct PostText {
    pub title: String,
    pub flair: String,
    pub selftext: String,
    pub description: String,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Specs {
    board: Option<String>,
    layout: Option<String>,
    switches: Option<String>,
    switch_type: Option<String>,
    switch_types: Vec<String>,
    keycaps: Option<String>,
    keycap_profile: Option<String>,
    keycap_material: Option<String>,
    plate: Option<String>,
    case_material: Option<String>,
    mount: Option<String>,
    stabilizers: Option<String>,
    sound: Option<String>,
    price: Option<u32>,
}

macro_rules! capture {
    ($text:expr, $pattern:literal) => {{
        static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new($pattern).unwrap());
        RE.captures($text)
            .and_then(|m| m.get(1))
            .map(|m| m.as_str().trim())
    }};
}

fn title_case(value: &str) -> String {
    let mut chars = value.chars();
    match chars.next() {
        Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str().to_lowercase()),
        None => String::new(),
    }
}

fn canonical(value: &str) -> String {
    match value.to_ascii_lowercase().as_str() {
        "aluminium" => "Aluminum".into(),
        "abs" | "pbt" | "pom" | "oem" | "dsa" | "xda" | "mt3" | "sa" | "tkl" | "fr4" => {
            value.to_ascii_uppercase()
        }
        _ => title_case(value),
    }
}

fn is_stated(value: &str) -> bool {
    !value.is_empty()
        && !matches!(
            value.to_ascii_lowercase().as_str(),
            "unknown" | "n/a" | "not listed" | "not specified" | "tbd" | "-" | "?"
        )
}

fn stated(value: Option<&str>) -> Option<String> {
    value.filter(|value| is_stated(value)).map(str::to_owned)
}

fn sized_layout(text: &str) -> Option<&str> {
    static SIZE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)\b(?:(?:40|60|65|75|96)\s*%|TKL\b|tenkeyless\b)").unwrap()
    });
    static NEGATED: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)\b(?:not(?:\s+(?:a|an|the))?|no)\s*$").unwrap());
    SIZE.find_iter(text)
        .find(|m| {
            let tail = &text[m.end()..];
            !NEGATED.is_match(&text[..m.start()])
                && !tail.starts_with(|c: char| c.is_alphanumeric())
                && !tail.trim_start().to_ascii_lowercase().starts_with(" off")
                && !tail.trim_start().to_ascii_lowercase().starts_with("off ")
        })
        .map(|m| m.as_str())
}

fn build_price(text: &str) -> Option<u32> {
    macro_rules! price_pattern {
        ($label:literal) => {
            LazyLock::new(|| {
                Regex::new(concat!(
                    r"(?im)", $label, r"(?:[\t ]*[:=][\t ]*|[\t ]+)",
                    r"(?<amount>(?<dollar>(?:US)?\$[\t ]*)?(?<whole>[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)",
                    r"(?:\.[0-9]{2})?(?<usd>[\t ]*USD\b)?)(?:$|[^\w.,]|[.,](?:$|[\t \r\n]))"
                ))
                .unwrap()
            })
        };
    }
    static EXPLICIT_TOTAL: LazyLock<Regex> = price_pattern!(
        r"(?:^|[;,:.!?–—(]|\$[0-9][0-9,.]*[\t ]+)[\t >*-]*(?:(?:build|board|keyboard)[\t ]+(?:price|cost|total)|total(?:[\t ]+(?:price|cost))?)\b"
    );
    static STANDALONE_PRICE: LazyLock<Regex> = price_pattern!(r"^[\t >*-]*(?:price|cost)\b");
    static COMPONENT_QUALIFIER: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?i)^[\t :(-]*(?:(?:for|on)\b.*?\b)?(?:switch(?:es)?|(?:GMK[\t ]+)?keycaps?|GMK[\t ]+set|stabilizers?|stabs|plates?|cases?|PCBs?)\b",
        )
        .unwrap()
    });
    static BUILD_QUALIFIER: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?i)\b(?:(?:full|whole)[\t ]+build|total|all[\t ]+in|everything|complete|built)\b",
        )
        .unwrap()
    });
    const OTHER_CURRENCIES: [&str; 18] = [
        "CAD", "AUD", "EUR", "GBP", "NZD", "SGD", "JPY", "CHF", "SEK", "NOK", "DKK", "PLN", "MXN",
        "BRL", "INR", "HKD", "KRW", "CNY",
    ];

    [&*EXPLICIT_TOTAL, &*STANDALONE_PRICE]
        .into_iter()
        .flat_map(|pattern| pattern.captures_iter(text))
        .find_map(|m| {
            if m.name("dollar").is_none() && m.name("usd").is_none() {
                return None;
            }
            let suffix = text[m.name("amount")?.end()..]
                .split([',', ';', '\n', '\r'])
                .next()?;
            let next_word = suffix
                .trim_start()
                .split(|c: char| !c.is_ascii_alphanumeric())
                .next()?;
            let foreign_currency = OTHER_CURRENCIES
                .iter()
                .any(|code| code.eq_ignore_ascii_case(next_word));
            let component_price =
                COMPONENT_QUALIFIER.is_match(suffix) && !BUILD_QUALIFIER.is_match(suffix);
            if foreign_currency || component_price {
                return None;
            }
            m.name("whole")?.as_str().replace(',', "").parse().ok()
        })
}

const SWITCH_NAMES: &[&str] = &[
    "switch",
    "switches",
    "switch name",
    "switches name",
    "switch used",
    "switches used",
];

fn labeled_fields(text: &str, title: bool) -> Vec<(String, &str)> {
    static LABEL: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)\b(keyboard(?: brand| model)?|board|kit|brand|model|",
            r"layout|switch(?:es)?(?: name| used| type)?|keycaps?|keycap profile|keycap material|",
            r"plate|case(?: material)?|mount(?:ing)?|stabilizers?|stabs|sound(?: profile)?|",
            r"(?:build |board |keyboard )?(?:price|cost|total))[\t ]*[:=][\t ]*"
        ))
        .unwrap()
    });
    let mut labels = LABEL
        .captures_iter(text)
        .filter(|label| {
            !title
                || text[..label.get(0).unwrap().start()]
                    .rsplit(['\n', '|', ';', ','])
                    .next()
                    .is_some_and(|prefix| {
                        prefix.trim_matches([' ', '\t', '>', '*', '-']).is_empty()
                    })
        })
        .peekable();
    let mut fields = Vec::new();
    while let Some(label) = labels.next() {
        let start = label.get(0).unwrap().end();
        let next = labels.peek().map(|next| next.get(0).unwrap().start());
        let label = label[1].to_ascii_lowercase();
        let clause = text[start..next.unwrap_or(text.len())]
            .split(['\r', '\n'])
            .next()
            .unwrap_or_default()
            .trim();
        let list = label == "switch type" || SWITCH_NAMES.contains(&label.as_str());
        let value = if list {
            if next.is_some() {
                clause.trim_end_matches(['|', ';', ',']).trim_end()
            } else {
                clause
            }
        } else {
            clause
                .split(['|', ';', ','])
                .next()
                .unwrap_or_default()
                .trim()
        };
        if is_stated(value) && (list || value.chars().count() <= 100) {
            fields.push((label, value));
        }
    }
    fields
}

fn field_value<'a>(fields: &[(String, &'a str)], names: &[&str]) -> Option<&'a str> {
    fields
        .iter()
        .find_map(|(label, value)| names.contains(&label.as_str()).then_some(*value))
}

fn labeled_board(fields: &[(String, &str)]) -> Option<String> {
    stated(field_value(
        fields,
        &["keyboard", "keyboard model", "board", "kit"],
    ))
    .or_else(|| {
        let brand = stated(field_value(fields, &["keyboard brand", "brand"]))?;
        let model = stated(field_value(fields, &["model"]))?;
        Some(format!("{brand} {model}"))
    })
}

pub fn extract_specs(post: &PostText) -> Specs {
    let strip_markup = |value: &str| value.replace("**", "").replace("__", "");
    let title = strip_markup(&post.title);
    let body = [&post.selftext, &post.description, &post.flair]
        .map(|value| strip_markup(value))
        .join("\n");
    let text = format!("{title}\n{body}");
    let fields = labeled_fields(&body, false);
    let title_fields = labeled_fields(&title, true);
    let field =
        |names: &[&str]| field_value(&fields, names).or_else(|| field_value(&title_fields, names));
    let board = labeled_board(&fields).or_else(|| labeled_board(&title_fields));
    let layout = sized_layout(&text)
        .or_else(|| {
            capture!(
                &text,
                r"(?im)(?:\blayout\s*[:=]\s*|^)((?:alice|split|full[- ]size))\s*$"
            )
        })
        .or_else(|| {
            capture!(
                &text,
                r"(?i)\b(alice|split|full[- ]size)\s+(?:layout|keyboard|board)\b"
            )
        })
        .map(|v| match v.to_ascii_lowercase().as_str() {
            "tkl" | "tenkeyless" => "TKL".into(),
            "full size" | "full-size" => "Full-size".into(),
            _ => canonical(&v.replace(' ', "")),
        });
    let switches = stated(field(SWITCH_NAMES));
    let typed = field(&["switch type"])
        .or_else(|| capture!(&text, r"(?i)\b((?:(?:silent|linear|tactile|clicky|magnetic|electrocapacitive|electro[- ]capacitive|hall effect)\s+){1,3})switch(?:es)?\b"))
        .unwrap_or_default();
    let type_text =
        format!("{typed} {}", switches.as_deref().unwrap_or_default()).to_ascii_lowercase();
    let switch_types: Vec<_> = [
        ("Linear", &["linear"][..]),
        ("Tactile", &["tactile"]),
        ("Clicky", &["clicky"]),
        ("Silent", &["silent"]),
        ("Magnetic", &["magnetic", "hall effect"]),
        (
            "Electrocapacitive",
            &[
                "electrocapacitive",
                "electro-capacitive",
                "electro capacitive",
            ],
        ),
    ]
    .into_iter()
    .filter(|(_, names)| {
        names.iter().any(|name| {
            type_text.match_indices(name).any(|(start, matched)| {
                let end = start + matched.len();
                (start == 0 || !type_text.as_bytes()[start - 1].is_ascii_alphanumeric())
                    && (end == type_text.len()
                        || !type_text.as_bytes()[end].is_ascii_alphanumeric())
            })
        })
    })
    .map(|(name, _)| name.to_owned())
    .collect();
    let keycaps = stated(field(&["keycap", "keycaps"]));
    let keycap_profile = capture!(&text, r"(?i)\b(?:keycap profile\s*[:=]\s*|profile\s+)(Cherry|OEM|DSA|XDA|SA|MT3|KAT|MDA|KAM)\b")
        .or_else(|| capture!(&text, r"(?i)\b(Cherry|OEM|DSA|XDA|SA|MT3|KAT|MDA|KAM)\s+(?:profile|(?:(?:PBT|ABS)\s+)?keycaps?)\b"))
        .or_else(|| capture!(keycaps.as_deref().unwrap_or_default(), r"(?i)\b(Cherry|OEM|DSA|XDA|SA|MT3|KAT|MDA|KAM)\b"))
        .map(|v| if v.eq_ignore_ascii_case("Cherry") { "Cherry".into() } else { v.to_ascii_uppercase() });
    let keycap_material = capture!(
        &text,
        r"(?i)\b(?:keycap material\s*[:=]\s*)?(PBT|ABS|POM)\s+keycaps?\b"
    )
    .or_else(|| capture!(&text, r"(?i)\bkeycap material\s*[:=]\s*(PBT|ABS|POM)\b"))
    .or_else(|| {
        capture!(
            keycaps.as_deref().unwrap_or_default(),
            r"(?i)\b(PBT|ABS|POM)\b"
        )
    })
    .map(canonical);
    let plate = stated(field(&["plate"]))
        .or_else(|| capture!(&text, r"(?i)\b(alumini?um|aluminum|steel|stainless steel|brass|POM|FR4|polycarbonate|carbon fiber|PC)\s+plate\b").map(canonical));
    let case_material = capture!(&text, r"(?i)\bcase(?: material)?\s*[:=]\s*(aluminum|aluminium|polycarbonate|injection-molded plastic|ABS|wood)\b")
        .or_else(|| capture!(&text, r"(?i)\b(aluminum|aluminium|polycarbonate|injection-molded plastic|ABS|wood)\s+case\b"))
        .map(canonical)
        .or_else(|| stated(field(&["case material"])));
    let mount = capture!(&text, r"(?i)\b(gasket|tray|top|bottom|sandwich|o-ring|integrated plate|leaf spring)[- ]mount(?:ed)?\b")
        .map(canonical)
        .or_else(|| stated(field(&["mount", "mounting"])).map(|v| canonical(&v)));
    let stabilizers = stated(field(&["stabilizer", "stabilizers", "stabs"]))
        .or_else(|| capture!(&text, r"(?i)\b(PCB screw-in|screw-in|PCB clip-in|clip-in|plate-mounted|Costar)\s+(?:stabilizers?|stabs)\b").map(canonical));
    let sound = capture!(&text, r"(?i)\b(thocky|clacky|creamy|marbly|quiet)\b").map(canonical);
    let price = build_price(&text);
    Specs {
        board,
        layout,
        switches,
        switch_type: switch_types.first().cloned(),
        switch_types,
        keycaps,
        keycap_profile,
        keycap_material,
        plate,
        case_material,
        mount,
        stabilizers,
        sound,
        price,
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn preserves_switch_names_and_infers_types_across_the_list() {
        let specs = extract_specs(&PostText {
            selftext: "Switches: Oil King (Linear) | Boba U4T (Tactile) | Plate: FR4".into(),
            ..Default::default()
        });
        assert_eq!(
            specs.switches.as_deref(),
            Some("Oil King (Linear) | Boba U4T (Tactile)")
        );
        assert_eq!(specs.switch_types, ["Linear", "Tactile"]);
        assert_eq!(specs.plate.as_deref(), Some("FR4"));
    }

    #[test]
    fn stops_scalar_specs_at_unlabeled_clauses() {
        let specs = extract_specs(&PostText {
            selftext: "Board: Keychron Q1 HE | Sound test".into(),
            ..Default::default()
        });
        assert_eq!(specs.board.as_deref(), Some("Keychron Q1 HE"));
    }

    #[test]
    fn finds_known_labels_after_a_comma() {
        for title in [true, false] {
            let mut post = PostText::default();
            let input = if title {
                &mut post.title
            } else {
                &mut post.selftext
            };
            *input = "Brand: Keychron, Model: Q1 HE".into();
            assert_eq!(
                extract_specs(&post).board.as_deref(),
                Some("Keychron Q1 HE")
            );
        }
    }

    #[test]
    fn falls_back_to_title_when_a_body_spec_is_a_placeholder() {
        for placeholder in ["not listed", "n/a", "unknown", "tbd", "-"] {
            let specs = extract_specs(&PostText {
                title: "Switches: Gateron Oil Kings".into(),
                selftext: format!("Switches: {placeholder}"),
                ..Default::default()
            });
            assert_eq!(specs.switches.as_deref(), Some("Gateron Oil Kings"));
        }
    }

    #[test]
    fn keeps_inline_lists_until_the_next_spec_label() {
        for separator in [" | ", "; "] {
            let specs = extract_specs(&PostText {
                selftext: format!("Switch type: Linear{separator}Silent{separator}Plate: FR4"),
                ..Default::default()
            });
            assert_eq!(specs.switch_types, ["Linear", "Silent"]);
            assert_eq!(specs.plate.as_deref(), Some("FR4"));
        }
        let specs = extract_specs(&PostText {
            selftext: "Switch type: Linear | Silent".into(),
            ..Default::default()
        });
        assert_eq!(specs.switch_types, ["Linear", "Silent"]);
    }

    #[test]
    fn prefers_explicit_body_and_flair_over_title_labels() {
        let mut post = PostText {
            title: "My first custom keyboard: sound test".into(),
            ..Default::default()
        };
        assert_eq!(extract_specs(&post).board, None);
        post.selftext = "Board: Keychron Q1 HE".into();
        assert_eq!(
            extract_specs(&post).board.as_deref(),
            Some("Keychron Q1 HE")
        );
        post.title = "Keyboard: Old Board".into();
        post.selftext.clear();
        post.flair = "Brand: Keychron | Model: Q1 HE".into();
        assert_eq!(
            extract_specs(&post).board.as_deref(),
            Some("Keychron Q1 HE")
        );
        post.flair.clear();
        assert_eq!(extract_specs(&post).board.as_deref(), Some("Old Board"));
    }

    #[test]
    fn separates_inline_spec_fields() {
        for separator in [" | ", "; ", " "] {
            let specs = extract_specs(&PostText {
                selftext: format!("**Keycaps:** GMK Dots{separator}**Plate:** FR4"),
                ..Default::default()
            });
            assert_eq!(specs.keycaps.as_deref(), Some("GMK Dots"));
            assert_eq!(specs.plate.as_deref(), Some("FR4"));
        }
    }

    #[test]
    fn extracts_labeled_models_and_switches_from_formatted_posts() {
        let shorts = extract_specs(&PostText {
            description: "**Keyboard brand:** Keychron | **Model:** Q1 HE\n- **Switches used:** Gateron Nebula".into(),
            ..Default::default()
        });
        assert_eq!(shorts.board.as_deref(), Some("Keychron Q1 HE"));
        assert_eq!(shorts.switches.as_deref(), Some("Gateron Nebula"));

        let reddit = extract_specs(&PostText {
            flair: "Keyboard: Keychron Q1 HE | Switch type: magnetic".into(),
            selftext: "**Switches:** Gateron Nebula".into(),
            ..Default::default()
        });
        assert_eq!(reddit.board.as_deref(), Some("Keychron Q1 HE"));
        assert_eq!(reddit.switches.as_deref(), Some("Gateron Nebula"));
        assert_eq!(reddit.switch_type.as_deref(), Some("Magnetic"));
    }
    use super::*;

    #[test]
    fn extracts_explicit_details_from_post_fields() {
        let post =
            serde_json::from_str(include_str!("../tests/fixtures/reddit-post.json")).unwrap();
        let specs = extract_specs(&post);
        assert_eq!(specs.board.as_deref(), Some("Fixture 75"));
        assert_eq!(specs.layout.as_deref(), Some("75%"));
        assert_eq!(specs.switches.as_deref(), Some("Fixture Silent Linear"));
        assert_eq!(specs.switch_types, ["Linear", "Silent"]);
        assert_eq!(specs.keycap_profile.as_deref(), Some("Cherry"));
        assert_eq!(specs.keycap_material.as_deref(), Some("PBT"));
        assert_eq!(specs.plate.as_deref(), Some("FR4"));
        assert_eq!(specs.case_material.as_deref(), Some("Aluminum"));
        assert_eq!(specs.mount.as_deref(), Some("Gasket"));
        assert_eq!(specs.stabilizers.as_deref(), Some("PCB clip-in"));
        assert_eq!(specs.sound.as_deref(), Some("Thocky"));
        assert_eq!(specs.price, Some(125));
    }

    #[test]
    fn recognizes_electrocapacitive_without_assuming_other_traits() {
        let post =
            serde_json::from_str(include_str!("../tests/fixtures/youtube-post.json")).unwrap();
        let specs = extract_specs(&post);
        assert_eq!(specs.switch_types, ["Electrocapacitive"]);
        assert!(specs.price.is_none());
        assert!(specs.plate.is_none());
        assert!(specs.layout.is_none());
        assert!(specs.stabilizers.is_none());
    }

    #[test]
    fn skips_layouts_the_post_explicitly_rules_out() {
        let specs = extract_specs(&PostText {
            title: "Not a 65% keyboard; my Zoom TKL with silent switches".into(),
            ..PostText::default()
        });
        assert_eq!(specs.layout.as_deref(), Some("TKL"));
    }

    #[test]
    fn uses_labeled_build_price_instead_of_part_prices() {
        let post = PostText {
            description: "Switches: $15\nKeycap price: $55\nBuild cost: $175".into(),
            ..PostText::default()
        };
        assert_eq!(extract_specs(&post).price, Some(175));
        let only_parts = PostText {
            description: "Switches: $15\nKeycap price: $55".into(),
            ..PostText::default()
        };
        assert_eq!(extract_specs(&only_parts).price, None);
    }

    #[test]
    fn uses_an_inline_total_after_part_prices() {
        for description in [
            "GMK set $140 ... total $480",
            "GMK set $140, switches $40; total $480.",
            "Price: $40\nGMK set $140 total $480",
            "GMK set $140; total: 480 USD",
            "Build cost: $480, switches: Gateron Oil Kings",
        ] {
            let post = PostText {
                description: description.into(),
                ..PostText::default()
            };
            assert_eq!(extract_specs(&post).price, Some(480), "{description}");
        }
    }

    #[test]
    fn accepts_shipping_notes_and_attached_usd_suffixes() {
        for description in [
            "Price: $480 including shipping",
            "Build cost: 480USD",
            "Price: 480USD including shipping",
            "Price: $480 all in",
        ] {
            let post = PostText {
                description: description.into(),
                ..PostText::default()
            };
            assert_eq!(extract_specs(&post).price, Some(480), "{description}");
        }
    }

    #[test]
    fn accepts_full_build_qualifiers_even_when_the_clause_names_parts() {
        for description in [
            "Price: $480 for the full build including switches",
            "Price: $480 ALL IN",
        ] {
            let post = PostText {
                description: description.into(),
                ..PostText::default()
            };
            assert_eq!(extract_specs(&post).price, Some(480), "{description}");
        }
    }

    #[test]
    fn leaves_inline_component_prices_unknown_without_a_build_total() {
        for description in [
            "switches $40",
            "GMK set $140, switches total $40",
            "daughter board price $40",
            "Price: $40 (switches)",
            "Price: 40USD for the switches",
            "Price: $40 for 70 switches",
            "Price: $480 CAD",
            "Price: $480 aud",
            "Build cost: $480 EUR including shipping",
            "Total: $480 GBP",
            "Build cost: 480",
        ] {
            let post = PostText {
                description: description.into(),
                ..PostText::default()
            };
            assert_eq!(extract_specs(&post).price, None, "{description}");
        }
    }

    #[test]
    fn blank_switch_fields_do_not_consume_the_next_line() {
        let specs = extract_specs(&PostText {
            selftext: "Switches:\r\nKeycaps: Cherry PBT\nSwitch type:\nPlate: Brass".into(),
            ..PostText::default()
        });
        assert!(specs.switches.is_none());
        assert!(specs.switch_types.is_empty());
        assert_eq!(specs.keycap_profile.as_deref(), Some("Cherry"));
        assert_eq!(specs.plate.as_deref(), Some("Brass"));
    }
}
