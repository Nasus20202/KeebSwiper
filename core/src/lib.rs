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
    pub switch_force: Option<String>,
    pub switch_travel: Option<String>,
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
        if let Some(value) = self.switch_force.as_deref().and_then(|value| {
            let (amount, unit) = value.split_once(' ')?;
            let amount: f64 = amount.parse().ok()?;
            match unit {
                "gf" => Some(amount),
                "cN" => Some(amount / 0.980665),
                _ => None,
            }
        }) && (0.0..=200.0).contains(&value)
        {
            let floor = (value / 10.0).floor() as u32 * 10;
            features.push(format!("Actuation force · {floor}–{} gf", floor + 9));
        }
        if let Some(value) = self
            .switch_travel
            .as_deref()
            .and_then(|value| value.strip_suffix(" mm")?.parse::<f64>().ok())
            && (0.0..=10.0).contains(&value)
        {
            let lower = (value * 2.0).floor() / 2.0;
            features.push(format!("Switch travel · {lower:.1}–{:.1} mm", lower + 0.5));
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
        features.sort_unstable();
        features.dedup();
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

    fn update(&mut self, vote: &Vote, recency: f64) {
        let features = vote.build.features();
        let (label, importance) = match vote.reaction {
            Reaction::Reject => (0.0, 1.0),
            Reaction::Like => (1.0, 1.0),
            Reaction::SuperLike => (1.0, 2.4),
        };
        let gradient = 0.8 * importance * recency * (label - self.score(&features))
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

fn similarity(left: &[String], right: &[String]) -> f64 {
    let overlap = left
        .iter()
        .filter(|feature| right.binary_search(feature).is_ok())
        .count();
    overlap as f64 / (left.len() + right.len() - overlap).max(1) as f64
}

pub fn recommend(votes: &[Vote], catalog: &[Keyboard]) -> Profile {
    let mut model = Model::default();
    for (index, vote) in votes.iter().enumerate() {
        let age = (votes.len() - index - 1) as f64;
        model.update(vote, (-age / 12.0).exp2());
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

    let mut candidates: Vec<_> = catalog
        .iter()
        .map(|build| {
            let features = build.features();
            let reasons = affinities
                .iter()
                .filter(|affinity| features.contains(&affinity.feature))
                .take(3)
                .map(|affinity| affinity.feature.clone())
                .collect();
            let recommendation = Recommendation {
                id: build.id.clone(),
                score: model.score(&features),
                reasons,
            };
            (recommendation, features, 0.0_f64)
        })
        .collect();
    candidates.sort_by(|a, b| b.0.score.total_cmp(&a.0.score));
    let mut recommendations = Vec::with_capacity(candidates.len());
    for _ in 0..candidates.len().min(16) {
        let best = candidates
            .iter()
            .enumerate()
            .max_by(|(left_index, left), (right_index, right)| {
                (left.0.score - 0.10 * left.2)
                    .total_cmp(&(right.0.score - 0.10 * right.2))
                    .then_with(|| right_index.cmp(left_index))
            })
            .map(|(index, _)| index)
            .expect("candidate exists");
        let (recommendation, features, _) = candidates.remove(best);
        for (_, other, overlap) in &mut candidates {
            *overlap = overlap.max(similarity(&features, other));
        }
        recommendations.push(recommendation);
    }
    recommendations.extend(
        candidates
            .into_iter()
            .map(|(recommendation, _, _)| recommendation),
    );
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

    #[test]
    fn recent_preferences_can_overtake_a_larger_older_history() {
        let votes: Vec<_> = (0..32)
            .map(|index| {
                if index < 28 {
                    Vote {
                        build: board("older", "65%", "Thocky"),
                        reaction: Reaction::Like,
                    }
                } else {
                    Vote {
                        build: board("recent", "TKL", "Clacky"),
                        reaction: Reaction::SuperLike,
                    }
                }
            })
            .collect();
        let candidates = [board("old", "65%", "Thocky"), board("new", "TKL", "Clacky")];
        let mut baseline = Model::default();
        for vote in &votes {
            baseline.update(vote, 1.0);
        }
        assert!(
            baseline.score(&candidates[0].features()) > baseline.score(&candidates[1].features())
        );
        assert_eq!(recommend(&votes, &candidates).recommendations[0].id, "new");
    }

    #[test]
    fn near_duplicate_suggestions_leave_room_for_alternatives() {
        let votes = [Vote {
            build: board("liked", "65%", "Thocky"),
            reaction: Reaction::Like,
        }];
        let candidates = [
            board("favorite", "65%", "Thocky"),
            board("duplicate", "65%", "Thocky"),
            board("alternative", "TKL", "Thocky"),
        ];
        let recommendations = recommend(&votes, &candidates).recommendations;
        assert_eq!(recommendations[0].id, "favorite");
        assert_eq!(recommendations[1].id, "alternative");
        assert!(recommendations[1].score < recommendations[2].score);
    }

    #[test]
    fn learns_transferable_switch_measurement_bands() {
        let switch = |id: &str, force: &str, travel: &str| Keyboard {
            id: id.into(),
            switch_force: Some(force.into()),
            switch_travel: Some(travel.into()),
            ..Keyboard::default()
        };
        let profile = recommend(
            &[Vote {
                build: switch("liked", "43 gf", "3.6 mm"),
                reaction: Reaction::Like,
            }],
            &[
                switch("heavy", "57 gf", "4.0 mm"),
                switch("similar", "45 cN", "3.8 mm"),
            ],
        );
        assert_eq!(profile.recommendations[0].id, "similar");
        assert_eq!(profile.recommendations[0].reasons.len(), 2);
    }
}
