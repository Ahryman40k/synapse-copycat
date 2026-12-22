//! Which way to set the wallpaper: found, named, or the reader's own command.
//!
//! **The adapters will never be complete.** There are more desktop shells,
//! daemons and compositors than any list here, and a new one each year. So
//! the last word is the reader's: a command of their own, with `{path}` where
//! the picture goes. That is what makes "every Linux" true rather than
//! aspirational.
//!
//! ⚠️ **No shell.** The command is split into words here and run directly,
//! with the picture's path as one whole word — a file called
//! `dusk; rm -rf ~.jpg` is a strange name, not an instruction.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::setters::{run_named, Fit, Setter, Step};
use crate::{available, Error, Result};

/// What the reader chose.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Choice {
    /// The first setter this machine has, in `Setter::all`'s order.
    #[default]
    Auto,
    /// This one, by the name it shows — for when the guess is wrong.
    Named { name: String },
    /// The reader's own command. `{path}` is replaced by the picture, `{fit}`
    /// by `fill`, `contain`, `stretch`, `centre` or `tile`. Without `{path}`
    /// the picture is added as the last word.
    Command { command: String },
}

/// What the custom command shows as, in reports.
pub const CUSTOM: &str = "your command";

impl Choice {
    /// The setter this choice comes to here — `None` for a command, or when
    /// nothing is found.
    fn setter(&self) -> Result<Option<Setter>> {
        match self {
            Choice::Auto => available()
                .first()
                .copied()
                .map(Some)
                .ok_or_else(|| Error::NoSetter {
                    tried: Setter::all().iter().map(|s| s.name().to_owned()).collect(),
                }),
            Choice::Named { name } => {
                Setter::from_name(name)
                    .map(Some)
                    .ok_or_else(|| Error::Failed {
                        setter: name.clone(),
                        detail: "not a setter this application knows".into(),
                    })
            }
            Choice::Command { .. } => Ok(None),
        }
    }

    /// The name of whatever would set it, for the interface to show.
    pub fn name(&self) -> Option<String> {
        match self.setter() {
            Ok(Some(setter)) => Some(setter.name().to_owned()),
            Ok(None) => Some(CUSTOM.to_owned()),
            Err(_) => None,
        }
    }

    /// Which fits it can honour. A command honours them all if it says
    /// `{fit}`, and only "whatever it does" otherwise.
    pub fn fits(&self) -> Vec<Fit> {
        match (self, self.setter()) {
            (Choice::Command { command }, _) if command.contains("{fit}") => vec![
                Fit::Fill,
                Fit::Contain,
                Fit::Stretch,
                Fit::Centre,
                Fit::Tile,
            ],
            (Choice::Command { .. }, _) => vec![Fit::Fill],
            (_, Ok(Some(setter))) => setter.fits().to_vec(),
            _ => Vec::new(),
        }
    }
}

/// Set the wallpaper as chosen, and say what did it.
pub fn set_with(path: &Path, fit: Fit, choice: &Choice) -> Result<String> {
    if !path.is_file() {
        return Err(Error::NotAFile(path.display().to_string()));
    }

    match (choice, choice.setter()?) {
        (Choice::Command { command }, _) => {
            let step = command_step(command, path, fit).ok_or_else(|| Error::Failed {
                setter: CUSTOM.into(),
                detail: "the command is empty".into(),
            })?;
            run_named(CUSTOM, &step)?;
            Ok(CUSTOM.to_owned())
        }
        (_, Some(setter)) => {
            setter.apply(path, fit)?;
            Ok(setter.name().to_owned())
        }
        (_, None) => unreachable!("only a command has no setter"),
    }
}

/// The reader's command as one step: words split, placeholders filled.
fn command_step(command: &str, path: &Path, fit: Fit) -> Option<Step> {
    let file = path.display().to_string();
    let fit = fit.name().to_lowercase();
    let mut words = split_words(command);
    if words.is_empty() {
        return None;
    }
    if !words.iter().any(|word| word.contains("{path}")) {
        words.push("{path}".into());
    }
    let words: Vec<String> = words
        .into_iter()
        .map(|word| word.replace("{path}", &file).replace("{fit}", &fit))
        .collect();
    Some(Step {
        program: words[0].clone(),
        args: words[1..].to_vec(),
    })
}

/// Split as a shell would split words — spaces, single and double quotes,
/// backslash — and nothing more: no variables, no globbing, no pipes.
fn split_words(line: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut started = false;
    let mut quote: Option<char> = None;
    let mut chars = line.chars();

    while let Some(c) = chars.next() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some('"'), '\\') => {
                if let Some(next) = chars.next() {
                    word.push(next);
                }
            }
            (Some(_), c) => word.push(c),
            (None, '\'' | '"') => {
                quote = Some(c);
                started = true;
            }
            (None, '\\') => {
                if let Some(next) = chars.next() {
                    word.push(next);
                    started = true;
                }
            }
            (None, c) if c.is_whitespace() => {
                if started || !word.is_empty() {
                    words.push(std::mem::take(&mut word));
                    started = false;
                }
            }
            (None, c) => word.push(c),
        }
    }
    if started || !word.is_empty() {
        words.push(word);
    }
    words
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn splits_like_a_shell_without_being_one() {
        assert_eq!(
            split_words(r#"qs -c 'noctalia shell' ipc call "wallpaper" set {path}"#),
            [
                "qs",
                "-c",
                "noctalia shell",
                "ipc",
                "call",
                "wallpaper",
                "set",
                "{path}"
            ]
        );
        assert_eq!(split_words(r"a\ b ''"), ["a b", ""]);
        assert!(split_words("   ").is_empty());
    }

    #[test]
    fn the_picture_is_one_word_whatever_its_name() {
        let path = PathBuf::from("/home/you/dusk; rm -rf ~.jpg");
        let step = command_step("mytool set {path} --mode {fit}", &path, Fit::Contain).unwrap();
        assert_eq!(step.program, "mytool");
        assert_eq!(
            step.args,
            ["set", "/home/you/dusk; rm -rf ~.jpg", "--mode", "contain"]
        );
    }

    #[test]
    fn without_a_placeholder_the_picture_comes_last() {
        let step = command_step("swaybg -m fill -i", Path::new("/p.jpg"), Fit::Fill).unwrap();
        assert_eq!(step.args, ["-m", "fill", "-i", "/p.jpg"]);
    }

    #[test]
    fn an_empty_command_is_no_command() {
        assert_eq!(command_step("  ", Path::new("/p.jpg"), Fit::Fill), None);
    }

    #[test]
    fn a_command_offers_every_fit_only_if_it_takes_one() {
        let with = Choice::Command {
            command: "t {path} {fit}".into(),
        };
        let without = Choice::Command {
            command: "t {path}".into(),
        };
        assert_eq!(with.fits().len(), 5);
        assert_eq!(without.fits(), [Fit::Fill]);
    }

    #[test]
    fn a_named_setter_is_used_as_named() {
        let choice = Choice::Named {
            name: "sway".into(),
        };
        assert_eq!(choice.name().as_deref(), Some("sway"));
        assert_eq!(choice.fits().len(), 5);
        let unknown = Choice::Named {
            name: "Enlightenment".into(),
        };
        assert_eq!(unknown.name(), None);
        assert!(unknown.fits().is_empty());
    }

    #[test]
    fn the_choice_reads_back_as_written() {
        for choice in [
            Choice::Auto,
            Choice::Named {
                name: "GNOME".into(),
            },
            Choice::Command {
                command: "x {path}".into(),
            },
        ] {
            let json = serde_json::to_string(&choice).unwrap();
            assert_eq!(serde_json::from_str::<Choice>(&json).unwrap(), choice);
        }
        assert_eq!(
            serde_json::to_value(Choice::Named {
                name: "sway".into()
            })
            .unwrap(),
            serde_json::json!({ "kind": "named", "name": "sway" })
        );
    }
}
