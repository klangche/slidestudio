#!/bin/bash
# Double-click to start SlideStudio. Works from any folder.
cd "$(dirname "$0")" || exit 1
exec /usr/bin/perl server/serve.pl
