#!/usr/bin/env python3
"""Replaces the product name "Chromium" with "Open Arc" in Chromium's
user-visible strings and keeps their translations.

grit identifies a translation by a fingerprint of the English text, so after
changing the English text this also renames each affected translation in the
.xtb files and swaps the product name inside it.

Run from chromium/src: python3 <path>/rebrand_strings.py
"""

import glob
import os
import re
import sys

sys.path.insert(0, os.path.join('tools', 'grit'))
from grit import grd_reader  # noqa: E402
from grit.node import message  # noqa: E402

GRD = 'chrome/app/chromium_strings.grd'
PARTS = ['chrome/app/settings_chromium_strings.grdp']
XTB_GLOB = 'chrome/app/resources/chromium_strings_*.xtb'

# "Chromium" as a word, but not in "The Chromium Authors" (copyright).
PRODUCT = re.compile(r'(?<!The )\bChromium\b')
NEW_NAME = 'Open Arc'
MESSAGE = re.compile(r'(<message\b[^>]*>)(.*?)(</message>)', re.S)


def message_ids(path):
  """Returns the fingerprint of every message, in document order."""
  root = grd_reader.Parse(path, debug=False, skip_validation_checks=True)
  return [
      node.GetCliques()[0].GetId() for node in root.Preorder()
      if isinstance(node, message.MessageNode)
  ]


def rebrand_messages(path):
  with open(path, encoding='utf-8') as f:
    text = f.read()
  new_text = MESSAGE.sub(
      lambda m: m.group(1) + PRODUCT.sub(NEW_NAME, m.group(2)) + m.group(3),
      text)
  with open(path, 'w', encoding='utf-8') as f:
    f.write(new_text)


def main():
  old_ids = message_ids(GRD)
  for path in [GRD] + PARTS:
    rebrand_messages(path)
  new_ids = message_ids(GRD)

  # Only the text changed, so the messages line up one to one.
  assert len(old_ids) == len(new_ids)
  renamed = {old: new for old, new in zip(old_ids, new_ids) if old != new}
  print(f'{len(renamed)} messages changed')

  translation = re.compile(r'<translation id="(\d+)">(.*?)</translation>',
                           re.S)
  for xtb in sorted(glob.glob(XTB_GLOB)):
    with open(xtb, encoding='utf-8') as f:
      text = f.read()

    def fix(m):
      if m.group(1) not in renamed:
        return m.group(0)
      body = PRODUCT.sub(NEW_NAME, m.group(2))
      return f'<translation id="{renamed[m.group(1)]}">{body}</translation>'

    with open(xtb, 'w', encoding='utf-8') as f:
      f.write(translation.sub(fix, text))


if __name__ == '__main__':
  main()
