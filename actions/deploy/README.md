# Beacon deploy action

Marks a deploy in [Beacon](https://github.com/tbdsux/beacon), which then compares the website's Web
Vitals before and after it. It needs only `curl` and `jq`, which GitHub's runners include.

Run it as the last step of the job that deploys, once per release:

```yaml
- uses: tbdsux/beacon/actions/deploy@main # or a commit SHA, to pin it
  continue-on-error: true # a missed marker should not fail the deploy
  with:
    url: https://beacon.example.com
    api-key: ${{ secrets.BEACON_API_KEY }}
    website-id: your-website-uuid
```

| Input         | Required | Notes                                                                            |
| :------------ | :------- | :------------------------------------------------------------------------------- |
| `url`         | yes      | Your Beacon URL. The runner must be able to reach it.                            |
| `api-key`     | yes      | An API key with the `write:annotations` scope, best limited to this one website. |
| `website-id`  | yes      | The website's UUID.                                                              |
| `title`       | no       | Up to 200 characters. Default: the short commit SHA.                             |
| `description` | no       | Up to 2,000 characters. Default: the first line of the commit message.           |

The commit message comes from the `push` or `workflow_run` event. For other events, run
`actions/checkout` first, or set `description`.
