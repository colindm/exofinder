import unittest
from unittest.mock import patch
import submissions as s


class Queue(unittest.TestCase):
    def setUp(self):
        self.pr = dict(number=42, headRefOid="abc", baseRefName="main", isDraft=False,
                       createdAt="2020-01-01T00:00:00Z", changedFiles=1, comments=[],
                       files=[dict(changeType="ADDED", path="reviews/123-test/user.json")])

    def test_only_additions(self):
        self.assertEqual(s.submission(self.pr), "reviews/123-test/user.json")
        self.assertIsNone(s.submission(dict(self.pr, changedFiles=2)))
        for path in ["reviews/../user.json", "candidates/1-foo.json\n", "vet.py"]:
            self.assertIsNone(s.submission(dict(self.pr, files=[dict(changeType="ADDED", path=path)])))
        self.pr["files"][0]["changeType"] = "MODIFIED"
        self.assertIsNone(s.submission(self.pr))

    @patch("submissions.alert")
    @patch("submissions.comment")
    def test_retry_and_dedup(self, comment, alert):
        marker = s.result_marker(self.pr)
        self.pr["comments"] = [dict(author=dict(login="stranger"), body=marker)]
        self.assertTrue(s.scan([self.pr]))
        comment.assert_called_once()
        alert.assert_called_with("Exofinder PRs waiting over 24 hours", "- #42")
        self.pr["comments"] = [dict(author=dict(login="github-actions"), body=m) for m in (s.ACK, marker)]
        self.assertFalse(s.scan([self.pr]))
        alert.assert_called_with("Exofinder PRs waiting over 24 hours", "")
        self.pr["headRefOid"] = "def"
        self.assertTrue(s.scan([self.pr]))
        comment.assert_called_once()

    @patch("submissions.api")
    def test_changed_head(self, api):
        api.return_value = dict(state="open", draft=False, base=dict(ref="main"), head=dict(sha="def"))
        self.assertFalse(s.current(self.pr))

    def test_review_metadata(self):
        for path in s.Path("reviews").glob("*/*.json"):
            item = s.json.loads(path.read_text())
            self.assertEqual(item["candidate"], path.parent.name)
            self.assertEqual(item["handle"], path.name.split(".")[0])
            s.datetime.fromisoformat(item["reviewed"])
