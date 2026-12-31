//! Clipboard history, in memory only.
use serde::Serialize;

const MAX_CLIPS: usize = 24;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ClipKind {
    Text,
    Image,
}

/// What the UI sees.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Clip {
    pub id: u32,
    pub kind: ClipKind,
    pub text: String,
    pub thumb: Option<String>,
    pub at: i64,
}

/// What goes back on the clipboard.
#[derive(Clone, Debug, PartialEq)]
pub enum Content {
    Text(String),
    /// A PNG file, which keeps large screenshots small in memory.
    Image(Vec<u8>),
}

#[derive(Default)]
pub struct Clips {
    next_id: u32,
    /// Newest first.
    items: Vec<(Clip, Content)>,
}

impl Clips {
    /// Copying something again moves it to the top.
    pub fn add(&mut self, content: Content, label: String, thumb: Option<String>, at: i64) {
        let known = self.items.iter().position(|(_, c)| *c == content);
        let mut item = match known {
            Some(i) => self.items.remove(i),
            None => {
                self.next_id += 1;
                let kind = if matches!(content, Content::Text(_)) { ClipKind::Text } else { ClipKind::Image };
                (Clip { id: self.next_id, kind, text: label, thumb, at }, content)
            }
        };
        item.0.at = at;
        self.items.insert(0, item);
        self.items.truncate(MAX_CLIPS);
    }

    pub fn list(&self) -> Vec<Clip> {
        self.items.iter().map(|(clip, _)| clip.clone()).collect()
    }

    pub fn content(&self, id: u32) -> Option<Content> {
        self.items.iter().find(|(clip, _)| clip.id == id).map(|(_, content)| content.clone())
    }

    /// Returns whether there was anything to forget.
    pub fn clear(&mut self) -> bool {
        !std::mem::take(&mut self.items).is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(clips: &mut Clips, s: &str, at: i64) {
        clips.add(Content::Text(s.into()), s.into(), None, at);
    }

    #[test]
    fn newest_first_without_duplicates() {
        let mut c = Clips::default();
        text(&mut c, "a", 1);
        text(&mut c, "b", 2);
        text(&mut c, "a", 3);
        let list = c.list();
        assert_eq!(list.iter().map(|i| (i.id, i.text.as_str(), i.at)).collect::<Vec<_>>(), [(1, "a", 3), (2, "b", 2)]);
        assert_eq!(c.content(2), Some(Content::Text("b".into())));
        assert!(c.clear() && !c.clear());
    }

    #[test]
    fn capped() {
        let mut c = Clips::default();
        (0..60).for_each(|i| text(&mut c, &i.to_string(), i));
        assert_eq!(c.list().len(), MAX_CLIPS);
        assert_eq!(c.list()[0].text, "59");
        assert_eq!(c.content(1), None);
    }
}
