//! Sample crate used by the Rust-GHAC test-suite.

use std::collections::HashMap;

pub const MAX_RETRIES: usize = 3;

/// A user of the system.
#[derive(Debug, Clone, PartialEq)]
pub struct User {
    pub id: u64,
    pub name: String,
    pub email: Option<String>,
    tags: Vec<String>,
}

#[derive(Debug, Default)]
pub struct Registry {
    users: HashMap<u64, User>,
    next_id: u64,
}

#[derive(Debug, Clone)]
pub enum Event {
    Login { user_id: u64 },
    Logout(u64),
    Tick,
}

pub trait Repository {
    type Item;
    fn get(&self, id: u64) -> Option<&Self::Item>;
    fn insert(&mut self, item: Self::Item) -> bool;
}

impl User {
    pub fn new(id: u64, name: impl Into<String>) -> Self {
        Self { id, name: name.into(), email: None, tags: Vec::new() }
    }

    pub fn display_name(&self) -> String {
        format!("{} <{}>", self.name, self.id)
    }

    pub fn add_tag(&mut self, tag: String) {
        self.tags.push(tag);
    }
}

impl Registry {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&mut self, mut user: User) -> u64 {
        let id = self.next_id;
        self.next_id += 1;
        user.id = id;
        self.users.insert(id, user);
        id
    }

    pub fn find(&self, id: u64) -> Option<&User> {
        self.users.get(&id)
    }
}

pub fn parse_id(input: &str) -> Result<u64, std::num::ParseIntError> {
    input.trim().parse::<u64>()
}

pub fn main() {
    let mut registry = Registry::new();
    let user = User::new(1, "Ada");
    registry.add(user);
}
