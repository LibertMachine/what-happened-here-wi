import unittest
from social_sync import apply_publications, youtube_id

EVENT = dict(title="Test landmark", location="Test, Wisconsin", year="1900", category="Local History",
             summary="Test summary", source="Test source", sourceUrl="https://example.org", lat=44.0, lng=-89.0, locationAccuracy="approximate")
DRAFT = {"youtubeId": "abcdefghijk", "event": EVENT}
class SyncTests(unittest.TestCase):
    def test_unpublished_does_nothing(self):
        self.assertEqual(apply_publications([], [], [DRAFT], set()), ([], []))
    def test_publish_and_repeat(self):
        ev, docs = apply_publications([], [], [DRAFT], {"abcdefghijk"})
        self.assertEqual(ev, [EVENT])
        self.assertEqual(docs[0]["storyTitle"], EVENT["title"])
        self.assertEqual(youtube_id(docs[0]["links"]["youtube"]), "abcdefghijk")
        self.assertEqual(apply_publications(ev, docs, [DRAFT], {"abcdefghijk"}), (ev, docs))
    def test_existing_story_reused(self):
        draft = {"youtubeId":"abcdefghijk", "story": {k: EVENT[k] for k in ("title", "location", "year")}}
        ev, docs = apply_publications([EVENT], [], [draft], {"abcdefghijk"})
        self.assertEqual(ev, [EVENT])
        self.assertEqual(len(docs), 1)
    def test_invalid_coordinates(self):
        draft = {**DRAFT, "event": {**EVENT, "lat": 100}}
        with self.assertRaises(ValueError):
            apply_publications([], [], [draft], set())
    def test_duplicate_queue(self):
        with self.assertRaises(ValueError):
            apply_publications([], [], [DRAFT, DRAFT], set())
    def test_missing_story(self):
        draft = {"youtubeId":"abcdefghijk", "story": {k: EVENT[k] for k in ("title", "location", "year")}}
        with self.assertRaises(ValueError):
            apply_publications([], [], [draft], {"abcdefghijk"})
    def test_existing_links_preserved(self):
        ev, docs = apply_publications([], [], [DRAFT], {"abcdefghijk"})
        docs[0]["links"]["facebook"] = "https://www.facebook.com/reel/123"
        self.assertEqual(apply_publications(ev, docs, [DRAFT], {"abcdefghijk"}), (ev, docs))
if __name__ == "__main__":
    unittest.main()
