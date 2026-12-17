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

    @patch("submissions.run")
    @patch("submissions.api")
    def test_notify_only_for_new_stalls(self, api, run):
        api.return_value = [dict(number=803, title="queue", body="- #200")]
        s.alert("queue", "- #200")
        run.assert_not_called()
        s.alert("queue", "- #200\n- #559")
        self.assertEqual(run.call_args_list[0].args[:3], ("gh", "issue", "comment"))
        self.assertIn("#559", run.call_args_list[0].args[-1])
        self.assertNotIn("#200", run.call_args_list[0].args[-1])
        run.reset_mock()
        api.return_value[0]["body"] = "- #200\n- #559"
        s.alert("queue", "- #200")
        self.assertEqual(run.call_count, 1)
        self.assertIn("PATCH", run.call_args.args)

    @patch("submissions.alert")
    @patch("submissions.api")
    def test_failure_and_recovery(self, api, alert):
        api.side_effect = [{"workflow_runs": [dict(conclusion="cancelled"),
                                             dict(conclusion="failure", html_url="publish-url")]},
                           {"workflow_runs": [dict(conclusion="success", html_url="queue-url")]}]
        s.monitor()
        alert.assert_any_call("Exofinder publish failed", "Inspect the failed run: publish-url")
        alert.assert_any_call("Exofinder submissions failed", "")

    @patch("submissions.alert")
    @patch("submissions.comment")
    def test_writer_does_not_duplicate_intake(self, comment, alert):
        self.assertTrue(s.scan([self.pr], notify=False))
        comment.assert_not_called()
        alert.assert_not_called()
