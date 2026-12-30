#!/bin/sh
# Add the current state of one add-on on main to its public branch as one commit,
# with an address that is fine to show.
#   tools/publish.sh account-styles "message" && git push github public:main
#   tools/publish.sh dark-textures "message" && git push github-dark-textures public-dark-textures:main
set -e
: "${2:?Give an add-on and a commit message}"
export GIT_AUTHOR_NAME="Jeffrey Winn" GIT_AUTHOR_EMAIL="3143997+jeffreyjwinn@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
GIT_INDEX_FILE=$(git rev-parse --git-dir)/publish-index
export GIT_INDEX_FILE
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
git read-tree main
leave_out() { git rm -r -q --cached --ignore-unmatch "$@"; }
case $1 in
  account-styles)
    branch=public
    leave_out dark-textures docs/dark-textures tests/dark_textures.py tests/theme.test.js
    ;;
  dark-textures)
    branch=public-dark-textures
    leave_out account-styles docs/LISTING.md docs/PRIVACY.md docs/images tests/betterbird.py tests/styles.test.js
    # Its README is written for the top folder.
    git update-index --add --cacheinfo "100644,$(git rev-parse main:dark-textures/README.md),README.md"
    leave_out dark-textures/README.md
    ;;
  *)
    echo "No such add-on: $1" >&2
    exit 1
    ;;
esac
parent=$(git rev-parse -q --verify "refs/heads/$branch" || true)
commit=$(git commit-tree "$(git write-tree)" ${parent:+-p "$parent"} -m "$2")
git update-ref "refs/heads/$branch" "$commit"
git log --oneline -1 "$branch"
