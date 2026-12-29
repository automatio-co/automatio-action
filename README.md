# Automatio agent task

A GitHub Action that hands a task to an [Automatio](https://automatio.ai) AI agent and gives you its answer. The agent can search the web and read pages, so a workflow can do research, check a live page after a deploy, or write a report on a schedule.

```yaml
name: Weekly dependency news
on:
  schedule:
    - cron: "0 7 * * 1"
jobs:
  news:
    runs-on: ubuntu-latest
    steps:
      - uses: automatio-co/automatio-action@v1
        id: news
        with:
          api-key: ${{ secrets.AUTOMATIO_API_KEY }}
          goal: Find what changed in Node.js, React and Postgres in the last seven days. List the breaking changes first, each with a link.
      - run: echo "$RESULT" > news.md
        env:
          RESULT: ${{ steps.news.outputs.result }}
```

The answer is also written to the job summary.

## Set up

1. In Automatio, open [Integrations > API Keys](https://automatio.ai/integrations?tab=api-keys) and generate a key with **Agent runs** switched on. **Max credits per job** limits what one task can spend.
2. In your repository, open **Settings > Secrets and variables > Actions** and save the key as `AUTOMATIO_API_KEY`.

## Inputs

| Input | Default | What it is |
| --- | --- | --- |
| `api-key` | required | Your API key, from a secret |
| `goal` | required | What you want done, in plain words |
| `continue-task-id` | | An earlier task whose words and results the agent may use |
| `wait-minutes` | `15` | How long to wait. With `0` the step only starts the task |
| `summary` | `true` | Write the answer to the job summary |

## Outputs

`task-id`, `status`, `result` and `credits-spent`.

The step fails when the task fails, is cancelled, needs an answer from a person, or still runs when the time is up. The outputs are set in each of these cases.

## Two things to know

- Pass `result` to a script through `env`, as above, and not inside `run`. It is text from an AI that read the web.
- GitHub does not give secrets to workflows started by a pull request from a fork, so the action cannot run there.

## What it is good for, and its limits

The answer is written by an AI. It suits research, summaries, checks of a public page and reports that a person reads. It can be wrong or incomplete, so do not let it decide alone on something you cannot undo, such as a release or a deletion.

If an answer is wrong or not acceptable, tell us at support@automatio.ai or open an issue here. You can also [report it to GitHub](https://github.com/contact/report-content).

## Your data

The action has no dependencies. It sends the goal and the key to `automatio.ai` and nothing else. How we handle it: [privacy policy](https://automatio.ai/privacy). Your use of Automatio follows our [terms](https://automatio.ai/terms-of-service); the code of this action is under the MIT license. Prices: [automatio.ai/pricing](https://automatio.ai/pricing). Help: support@automatio.ai
