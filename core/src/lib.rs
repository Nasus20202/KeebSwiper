use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

mod specs;
pub use specs::{PostText, extract_specs};

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Keyboard {
    pub id: String,
    pub layout: Option<String>,
    pub case_material: Option<String>,
    pub mount: Option<String>,
    pub plate: Option<String>,
    pub switch_type: Option<String>,
    pub switch_types: Vec<String>,
    pub switches: Option<String>,
    pub keycap_profile: Option<String>,
    pub keycap_material: Option<String>,
    pub stabilizers: Option<String>,
    pub sound: Option<String>,
    pub price: Option<u32>,
}

impl Keyboard {
    fn features(&self) -> Vec<String> {
        let mut features: Vec<_> = [
            ("Layout", &self.layout),
            ("Case", &self.case_material),
            ("Mount", &self.mount),
            ("Plate", &self.plate),
            ("Switch type", &self.switch_type),
            ("Switch", &self.switches),
            ("Keycap profile", &self.keycap_profile),
            ("Keycap material", &self.keycap_material),
            ("Stabilizers", &self.stabilizers),
            ("Sound", &self.sound),
        ]
        .into_iter()
        .filter_map(|(category, value)| {
            let value = value.as_deref()?.trim();
            (!value.is_empty()).then(|| format!("{category} · {value}"))
        })
        .collect();
        for kind in &self.switch_types {
            if Some(kind) != self.switch_type.as_ref() {
                features.push(format!("Switch type · {kind}"));
            }
        }
        if let Some(price) = self.price {
            let band = match price {
                0..=99 => "Under $100",
                100..=199 => "$100–199",
                200..=349 => "$200–349",
                _ => "$350+",
            };
            features.push(format!("Budget · {band}"));
        }
        features
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Reaction {
    Reject,
    Like,
    SuperLike,
}

#[derive(Deserialize)]
pub struct Vote {
    pub build: Keyboard,
    pub reaction: Reaction,
}

#[derive(Default)]
struct Model {
    weights: BTreeMap<String, f64>,
}

impl Model {
    fn score(&self, features: &[String]) -> f64 {
        let sum: f64 = features
            .iter()
            .filter_map(|key| self.weights.get(key))
            .sum();
        let scaled = sum / (features.len().max(1) as f64).sqrt();
        1.0 / (1.0 + (-scaled).exp())
    }

    fn update(&mut self, vote: &Vote) {
        let features = vote.build.features();
        let (label, importance) = match vote.reaction {
            Reaction::Reject => (0.0, 1.0),
            Reaction::Like => (1.0, 1.0),
            Reaction::SuperLike => (1.0, 2.4),
        };
        let gradient = 0.8 * importance * (label - self.score(&features))
            / (features.len().max(1) as f64).sqrt();
        for feature in features {
            let weight = self.weights.entry(feature).or_default();
            *weight = (*weight * 0.98 + gradient).clamp(-4.0, 4.0);
        }
    }
}

#[derive(Serialize)]
pub struct Recommendation {
    id: String,
    score: f64,
    reasons: Vec<String>,
}

#[derive(Serialize)]
pub struct Affinity {
    feature: String,
    weight: f64,
}

#[derive(Serialize)]
pub struct Profile {
    recommendations: Vec<Recommendation>,
    affinities: Vec<Affinity>,
}

pub fn recommend(votes: &[Vote], catalog: &[Keyboard]) -> Profile {
    let mut model = Model::default();
    for vote in votes {
        model.update(vote);
    }

    let mut affinities: Vec<_> = model
        .weights
        .iter()
        .filter(|&(_, weight)| *weight > 0.0)
        .map(|(feature, &weight)| Affinity {
            feature: feature.clone(),
            weight,
        })
        .collect();
    affinities.sort_by(|a, b| b.weight.total_cmp(&a.weight));

    let mut recommendations: Vec<_> = catalog
        .iter()
        .map(|build| {
            let features = build.features();
            let reasons = affinities
                .iter()
                .filter(|affinity| features.contains(&affinity.feature))
                .take(3)
                .map(|affinity| affinity.feature.clone())
                .collect();
            Recommendation {
                id: build.id.clone(),
                score: model.score(&features),
                reasons,
            }
        })
        .collect();
    recommendations.sort_by(|a, b| b.score.total_cmp(&a.score));
    Profile {
        recommendations,
        affinities,
    }
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen(js_name = extractSpecs)]
    pub fn extract_specs_js(post: JsValue) -> Result<JsValue, JsValue> {
        let post: PostText = serde_wasm_bindgen::from_value(post)?;
        Ok(serde_wasm_bindgen::to_value(&extract_specs(&post))?)
    }

    #[wasm_bindgen(js_name = recommend)]
    pub fn recommend_js(votes: JsValue, catalog: JsValue) -> Result<JsValue, JsValue> {
        let votes: Vec<Vote> = serde_wasm_bindgen::from_value(votes)?;
        let catalog: Vec<Keyboard> = serde_wasm_bindgen::from_value(catalog)?;
        Ok(serde_wasm_bindgen::to_value(&recommend(&votes, &catalog))?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn board(id: &str, layout: &str, sound: &str) -> Keyboard {
        Keyboard {
            id: id.into(),
            layout: Some(layout.into()),
            sound: Some(sound.into()),
            ..Keyboard::default()
        }
    }

    #[test]
    fn learns_both_positive_and_negative_preferences() {
        let catalog = [
            board("clicky", "TKL", "Clacky"),
            board("similar", "65%", "Thocky"),
            board("new", "75%", "Creamy"),
        ];
        let profile = recommend(
            &[
                Vote {
                    build: board("like", "65%", "Thocky"),
                    reaction: Reaction::Like,
                },
                Vote {
                    build: board("reject", "TKL", "Clacky"),
                    reaction: Reaction::Reject,
                },
            ],
            &catalog,
        );
        let [similar, neutral, rejected] = profile.recommendations.as_slice() else {
            panic!("expected three recommendations");
        };
        assert_eq!(similar.id, "similar");
        assert!(
            similar
                .reasons
                .iter()
                .any(|reason| reason.contains("Thocky"))
        );
        assert!(similar.score > 0.5);
        assert_eq!(neutral.score, 0.5);
        assert!(rejected.score < 0.5);
    }

    #[test]
    fn super_likes_teach_more_than_likes() {
        let catalog = [board("candidate", "65%", "Thocky")];
        let score = |reaction| {
            recommend(
                &[Vote {
                    build: board("one", "65%", "Thocky"),
                    reaction,
                }],
                &catalog,
            )
            .recommendations[0]
                .score
        };
        assert!(score(Reaction::SuperLike) > score(Reaction::Like));
    }

    #[test]
    fn unknown_specs_do_not_train_fabricated_preferences() {
        let profile = recommend(
            &[Vote {
                build: Keyboard::default(),
                reaction: Reaction::Like,
            }],
            &[board("test", "65%", "Thocky")],
        );
        assert!(profile.affinities.is_empty());
        assert_eq!(profile.recommendations[0].score, 0.5);
    }
}
